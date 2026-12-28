// ── External Dependencies & Registrations
import Papa, { type ParseError } from 'papaparse';

// ── DPUse Framework
import { DEFAULT_DELIMITED_TEXT_READING_CONFIG } from '@dpuse/dpuse-shared';
import { loadReaderShared } from '@dpuse/dpuse-shared';
import type {
    AuditStreamOptions,
    DelimitedTextReadingConfig,
    ParsedRecord,
    ParsedRecordsChunk,
    ParsePreviewOptions,
    ParsePreviewResult,
    ParserInterface,
    ParseStreamOptions,
    ParseStreamSummary,
    SampleIssue,
    StreamAudit,
    ToolConfig,
    ValueDelimiterId
} from '@dpuse/dpuse-shared';
import { constructIssueCollector, constructTextDecoder, countReplacementCharacters } from '@dpuse/dpuse-shared';
import { getValueDelimiterCharacter, parseDelimitedPreview } from '@dpuse/dpuse-shared';

// ── Types ────────────────────────────────────────────────────────────────────────────────────────────────────────────

type LineEnding = '\n' | '\r' | '\r\n';

// What 'Papa.Parser.parse' returns. Its own types leave it as 'any'.
interface PapaParseResult {
    data: string[][];
    errors: ParseError[];
    meta: { cursor: number };
}

// Reads delimited text a piece at a time and counts what it reads, for a stream and a preview alike.
interface RecordReader {
    finish: () => void;
    isLimitReached: () => boolean; // The record limit stopped the read, so text pushed after it is not read.
    push: (text: string) => void;
    readonly counts: { commentLineCount: number; emptyLineCount: number; lineCount: number; nonUniformRecordCount: number; recordCount: number };
    readonly records: ParsedRecord[];
}

// ── Constants ────────────────────────────────────────────────────────────────────────────────────────────────────────

// Every option 'Papa.Parser' reads, pinned so a Papa Parse upgrade cannot change how a file is read. 'fastMode' and
// 'step' are left out rather than set to undefined, which 'exactOptionalPropertyTypes' rejects. Without 'fastMode',
// Papa Parse splits text that has no quotes in it without looking for quotes. See
// https://www.papaparse.com/docs#config. The comment, quote and escape characters are the defaults here, and
// 'constructReadingConfig' replaces them with the ones the user chose.
const DEFAULT_CONFIG = { comments: false, escapeChar: '"', preview: 0, quoteChar: '"' } as const;

// WebKit hands over a file stream in pieces of about 18 MB, against about 2 MB in Chromium. Each piece is decoded and
// parsed in slices of this size, as the other parser tools do, so the tools are compared on the same work.
const MAX_SLICE_BYTE_COUNT = 1_048_576;

const MAX_ISSUE_VALUE_LENGTH = 50; // A value shown with an issue is cut short past this, because one never closed can run to the end of the text.

const DEFAULT_RECORD_BUFFER_SIZE = 10_000;

// Papa Parse's codes for quote problems, as the codes csv-parse uses for the same problems. The app has its own wording
// for csv-parse's codes, so a problem reads the same whichever parser found it.
const ISSUE_IDS: Partial<Record<ParseError['code'], string>> = { InvalidQuotes: 'CSV_INVALID_CLOSING_QUOTE', MissingQuotes: 'CSV_QUOTE_NOT_CLOSED' };

// ── Tools ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export class Tool implements ParserInterface {
    private readonly toolConfigs;

    constructor(toolConfigs: ToolConfig[]) {
        this.toolConfigs = toolConfigs;
    }

    /**
     * Parse stream. Reads delimited text from the stream. The caller owns the stream and its fetch, so a failed fetch is
     * the caller's to report. Aborting the signal stops the read and rejects with the signal's reason. A record the
     * parser cannot read is skipped and reported as an issue in the summary, as 'parsePreview' does, so one bad record
     * does not stop the read.
     */
    async *parseStream(stream: ReadableStream<Uint8Array>, options: ParseStreamOptions): AsyncGenerator<ParsedRecordsChunk, ParseStreamSummary, undefined> {
        options.abortSignal.throwIfAborted();
        const recordsPerChunk = Math.max(1, Math.floor(options.chunkSize ?? DEFAULT_RECORD_BUFFER_SIZE));
        const { addIssue, summariseIssues } = constructIssueCollector();
        const readingConfig = options.delimitedTextReadingConfig ?? DEFAULT_DELIMITED_TEXT_READING_CONFIG;
        const recordReader = constructRecordReader(getValueDelimiterCharacter(options.valueDelimiterId), addIssue, readingConfig);
        const reader = stream.getReader();
        // The stream may not be tied to the signal, so an abort cancels the read rather than waiting for the next
        // piece.
        const cancelRead = (): void => {
            void reader.cancel(options.abortSignal.reason).catch(ignoreCancelFailure);
        };
        options.abortSignal.addEventListener('abort', cancelRead, { once: true });

        try {
            const decoder = await constructTextDecoder(options.encodingId, this.toolConfigs);
            let byteCount = 0;
            let replacementCharacterCount = 0;
            let result = await reader.read();
            while (!result.done && !recordReader.isLimitReached()) {
                byteCount += result.value.length;
                for (let sliceStart = 0; sliceStart < result.value.length && !recordReader.isLimitReached(); sliceStart += MAX_SLICE_BYTE_COUNT) {
                    options.abortSignal.throwIfAborted();
                    const decodedSlice = decoder.decode(result.value.subarray(sliceStart, sliceStart + MAX_SLICE_BYTE_COUNT), { stream: true });
                    if (decodedSlice.length === 0) continue;
                    replacementCharacterCount += countReplacementCharacters(decodedSlice);
                    recordReader.push(decodedSlice);
                    yield* takeChunks(recordReader.records, recordsPerChunk, options.abortSignal, false);
                }
                if (!recordReader.isLimitReached()) result = await reader.read();
            }
            options.abortSignal.throwIfAborted();

            // A read that stopped at the record limit did not read the rest of the item. Its lines and bytes are those
            // of the pieces handed over, which run a little past the last record.
            const isLimitReached = recordReader.isLimitReached();
            const finalText = isLimitReached ? '' : decoder.decode();
            if (finalText.length > 0) {
                replacementCharacterCount += countReplacementCharacters(finalText);
                recordReader.push(finalText);
            }
            recordReader.finish();
            yield* takeChunks(recordReader.records, recordsPerChunk, options.abortSignal, true);
            return { byteCount, ...recordReader.counts, ...(isLimitReached && { isComplete: false }), ...summariseIssues(), replacementCharacterCount };
        } finally {
            options.abortSignal.removeEventListener('abort', cancelRead);
            void reader.cancel().catch(ignoreCancelFailure); // Releases the item when the receiver stops before the end. A stream already read through ignores it.
        }
    }

    /**
     * Parse preview. Reads the text decoded from the preview's bytes with the decoder 'parseStream' uses. 'isComplete'
     * says whether the preview is the whole file rather than its start, so a quote still open at its end is an error
     * rather than a value the preview cut off.
     */
    async parsePreview(bytes: Uint8Array, options: ParsePreviewOptions): Promise<ParsePreviewResult> {
        // The choice of delimiter is shared, so every parser makes it the same way.
        const decoder = await constructTextDecoder(options.encodingId, this.toolConfigs);
        const readingConfig = options.delimitedTextReadingConfig ?? DEFAULT_DELIMITED_TEXT_READING_CONFIG;
        return await parseDelimitedPreview(bytes, options, decoder, ({ text }, delimiter, isComplete) =>
            Promise.resolve(parseTextWithDelimiter(text, delimiter, isComplete, readingConfig))
        );
    }

    /**
     * Audit stream. Reads the records as 'parseStream' does and audits their values with the shared reader library,
     * 'dpuse-reader-shared', so no record is handed over to be audited. Yields the number of records in each chunk
     * once it is audited, and returns the audit for the caller to complete.
     */
    async *auditStream(stream: ReadableStream<Uint8Array>, options: AuditStreamOptions): AsyncGenerator<{ recordCount: number }, StreamAudit, undefined> {
        const { auditParsedStream } = await loadReaderShared(this.toolConfigs);
        return yield* auditParsedStream(this.parseStream(stream, options), options.hasHeaders);
    }
}

// ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// Reads text as it arrives. Each piece is parsed together with the record held back from the piece before, and the last
// record is held back again, because the piece may end part way through it. Papa Parse says where the records it
// returned end, so the rest is kept for the next piece. A record with a quote never closed is held back to the end of
// the text, as Papa Parse's own streaming does. The line ending is found in the first piece, because Papa Parse reads
// one kind of line ending per parse, as its own streaming does.
//
// Counts follow the other parser tools: every line ending ends a line, the text after the last one is a line even when
// empty, and that empty line is the only empty line counted. A blank line anywhere else is a record. A value with
// nothing in it is null. Papa Parse does not say whether a value was quoted, so an empty quoted value, '""', is null
// too.
//
// A comment line is counted as it is passed over: a line that starts with the comment character. Papa Parse does not
// say which lines it took as comments, so a line inside a quoted value that starts with the character is counted too.
// The read stops once it has the record limit, and the records read after it in the same piece are left out.
function constructRecordReader(delimiter: string, addIssue: (issue: SampleIssue) => void, readingConfig: DelimitedTextReadingConfig): RecordReader {
    const { commentCharacter, recordLimit } = readingConfig;
    let parser: Papa.Parser | undefined;
    let lineEnding: LineEnding | undefined;
    let heldText = '';
    let hasText = false;
    let lineEndingCount = 0; // In the text parsed so far, not the text held back.
    let firstValueCount: number | undefined;
    let lastCharacter = '';
    const records: ParsedRecord[] = [];
    const counts = { commentLineCount: 0, emptyLineCount: 0, lineCount: 0, nonUniformRecordCount: 0, recordCount: 0 };
    const isLimitReached = (): boolean => recordLimit !== undefined && counts.recordCount >= recordLimit;

    const parse = (isFinal: boolean): void => {
        if (heldText === '' || isLimitReached()) return;
        lineEnding ??= determineLineEnding(heldText, isFinal);
        if (lineEnding === undefined) return; // The first line ending cannot be told yet, so the text waits for the next piece.
        const currentLineEnding = lineEnding;
        parser ??= new Papa.Parser({ ...DEFAULT_CONFIG, ...constructReadingConfig(readingConfig), delimiter, newline: currentLineEnding });
        const result = parser.parse(heldText, 0, !isFinal) as PapaParseResult;
        const readText = isFinal ? heldText : heldText.slice(0, result.meta.cursor);
        const skippedRecordIndexes = reportIssues(result, currentLineEnding, isFinal);
        for (const [recordIndex, values] of result.data.entries()) {
            if (isLimitReached()) break;
            if (skippedRecordIndexes.has(recordIndex)) continue;
            if (firstValueCount === undefined) firstValueCount = values.length;
            else if (values.length !== firstValueCount) counts.nonUniformRecordCount++;
            records.push(values.map((value) => (value === '' ? null : value)));
            counts.recordCount++;
        }
        lineEndingCount += countLineEndings(readText, currentLineEnding);
        if (commentCharacter !== '') counts.commentLineCount += countCommentLines(readText, currentLineEnding, commentCharacter);
        heldText = isFinal ? '' : heldText.slice(result.meta.cursor);
    };

    // Papa Parse keeps a record with a quote problem, so the record is left out here and every problem in it reported,
    // as the other parser tools do. Problems in the record held back wait until it is read whole, so each is reported
    // once.
    const reportIssues = (result: PapaParseResult, currentLineEnding: LineEnding, isFinal: boolean): Set<number> => {
        const skippedRecordIndexes = new Set<number>();
        for (const error of result.errors) {
            if (error.row == null || (!isFinal && error.row >= result.data.length)) continue;
            addIssue(constructParseIssue(error, heldText, lineEndingCount, currentLineEnding, isFinal));
            skippedRecordIndexes.add(error.row);
        }
        return skippedRecordIndexes;
    };

    return {
        counts,
        isLimitReached,
        records,
        finish: (): void => {
            parse(true);
            if (!hasText) return;
            const isLineEndingLast = lastCharacter === '\n' || lastCharacter === '\r';
            counts.emptyLineCount = isLineEndingLast ? 1 : 0;
            counts.lineCount = lineEndingCount + 1;
        },
        push: (text: string): void => {
            hasText = true;
            lastCharacter = text.at(-1) ?? lastCharacter;
            heldText += text;
            parse(false);
        }
    };
}

// A stream that has already failed fails again when it is cancelled, and a stream can fail to cancel. Either way the
// read's own failure is the one reported, so this one is dropped, rather than left as an error nothing handles.
function ignoreCancelFailure(): void {
    // Nothing to do.
}

// Hands over the records read so far, a chunk at a time. Only full chunks go until the text has all been read, then the
// rest goes too. The abort is checked before each chunk, because a receiver can abort between asking for one chunk and
// the next.
function* takeChunks(records: ParsedRecord[], recordsPerChunk: number, abortSignal: AbortSignal, isFinal: boolean): Generator<ParsedRecordsChunk> {
    while (records.length >= recordsPerChunk || (isFinal && records.length > 0)) {
        abortSignal.throwIfAborted();
        yield { records: records.splice(0, recordsPerChunk), typeId: 'parsingRecordArray' };
    }
}

// A preview cut short can stop part way through its last record, so that record is held back and left out without an
// issue, quote or not. Otherwise a preview of the first 64 KB would count one record more than the same text read
// again, which ends at its last line ending. A whole file is read to its end, so a quote still open there is an issue.
function parseTextWithDelimiter(
    text: string,
    delimiter: ValueDelimiterId,
    isComplete: boolean,
    readingConfig: DelimitedTextReadingConfig
): { issues: SampleIssue[]; records: ParsedRecord[] } {
    const issues: SampleIssue[] = [];
    const recordReader = constructRecordReader(
        getValueDelimiterCharacter(delimiter),
        (issue) => {
            issues.push(issue);
        },
        readingConfig
    );
    if (text !== '') recordReader.push(text);
    if (isComplete) recordReader.finish();
    return { issues, records: recordReader.records };
}

// The line ending of the first line, or undefined while it cannot be told: until a line ending arrives, and while the
// text ends in a '\r' whose '\n' may come in the next piece. Text with no line ending is read as one line, whichever is
// used.
function determineLineEnding(text: string, isFinal: boolean): LineEnding | undefined {
    const index = text.search(/[\n\r]/u);
    if (index === -1) return isFinal ? '\n' : undefined;
    if (text[index] === '\n') return '\n';
    if (index === text.length - 1) return isFinal ? '\r' : undefined;
    return text[index + 1] === '\n' ? '\r\n' : '\r';
}

// The comment, quote and escape characters the user chose, as Papa Parse takes them. Papa Parse has no setting for
// reading with no quote character, so its fast mode is used for that: it splits the text without looking for quotes.
function constructReadingConfig(readingConfig: DelimitedTextReadingConfig): { comments: string | false; escapeChar: string; fastMode?: true; quoteChar: string } {
    const { commentCharacter, escapeCharacter, quoteCharacter } = readingConfig;
    const quoteChar = quoteCharacter === '' ? DEFAULT_CONFIG.quoteChar : quoteCharacter;
    return {
        comments: commentCharacter === '' ? false : commentCharacter,
        escapeChar: escapeCharacter ?? quoteChar,
        quoteChar,
        ...(quoteCharacter === '' && { fastMode: true as const })
    };
}

// The lines of the text that start with the comment character. The text starts at the start of a line.
function countCommentLines(text: string, lineEnding: LineEnding, commentCharacter: string): number {
    let count = text.startsWith(commentCharacter) ? 1 : 0;
    for (let index = text.indexOf(lineEnding); index !== -1; index = text.indexOf(lineEnding, index + lineEnding.length)) {
        if (text.startsWith(commentCharacter, index + lineEnding.length)) count++;
    }
    return count;
}

function countLineEndings(text: string, lineEnding: LineEnding): number {
    let count = 0;
    for (let index = text.indexOf(lineEnding); index !== -1; index = text.indexOf(lineEnding, index + lineEnding.length)) count++;
    return count;
}

// Papa Parse says where in the text the value with the problem starts, so its line is counted from there. A record
// whose closing quote is malformed is a warning, because the records after it are still read. A quote never closed is
// an error, because it takes in the rest of the text, and so it runs to the last line.
function constructParseIssue(error: ParseError, text: string, lineEndingCountBefore: number, lineEnding: LineEnding, isFinal: boolean): SampleIssue {
    const valueStart = error.index ?? 0;
    const lineNumber = lineEndingCountBefore + countLineEndings(text.slice(0, valueStart), lineEnding) + 1;
    const isQuoteNotClosed = error.code === 'MissingQuotes';
    const textAfterValue = isFinal && isQuoteNotClosed ? text.slice(valueStart).replace(/[\n\r]+$/u, '') : '';
    const endLineNumber = lineNumber + countLineEndings(textAfterValue, lineEnding);
    const value = /^[^\n\r]*/u.exec(text.slice(valueStart, valueStart + MAX_ISSUE_VALUE_LENGTH + 1))?.[0] ?? ''; // Up to its line's end, because Papa Parse can take in text past the value's own end.
    return {
        endLineNumber: endLineNumber > lineNumber ? endLineNumber : undefined,
        fieldNumber: undefined,
        id: ISSUE_IDS[error.code] ?? error.code,
        lineNumber,
        message: error.message,
        severityId: isQuoteNotClosed ? 'error' : 'warning',
        value: value.length > MAX_ISSUE_VALUE_LENGTH ? `${value.slice(0, MAX_ISSUE_VALUE_LENGTH)}…` : value
    };
}
