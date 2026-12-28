// ── External Dependencies & Registrations
import { describe, expect, it, vi } from 'vitest';

// ── Local Framework
import { DEFAULT_DELIMITED_TEXT_READING_CONFIG } from '@dpuse/dpuse-shared';
import { Tool } from '@/index';
import type { AuditStreamOptions, CompleteStreamAuditOptions, ParsedRecordsChunk, ParseStreamOptions, ParseStreamSummary } from '@dpuse/dpuse-shared';
import { constructOtherValueDelimiterId, constructTextDecoder, loadReaderShared } from '@dpuse/dpuse-shared';
import type { StreamAudit, ToolConfig, ValueDelimiterId } from '@dpuse/dpuse-shared';

// ── Mocks ────────────────────────────────────────────────────────────────────────────────────────────────────────────

// The shared decoder runs as it is, except for 'cp850'. The browser cannot read that encoding, so the shared decoder
// would load the decoder tool from the network. A stand-in decoder is returned instead, in which 0x82 is 'é'.
vi.mock('@dpuse/dpuse-shared', async (importOriginal) => {
    const original = await importOriginal<typeof import('@dpuse/dpuse-shared')>();
    const decode = (input?: Uint8Array): string => Array.from(input ?? [], (byte) => (byte === 0x82 ? 'é' : String.fromCodePoint(byte))).join('');
    const constructTextDecoder: typeof original.constructTextDecoder = (encodingId, toolConfigs) =>
        encodingId === 'cp850' ? Promise.resolve({ decode, encoding: 'cp850' }) : original.constructTextDecoder(encodingId, toolConfigs);
    // The shared reader library is loaded from the network too. The package the tests install stands in for it.
    const loadReaderShared: typeof original.loadReaderShared = async () => await import('@dpuse/dpuse-reader-shared');
    return { ...original, constructTextDecoder: vi.fn(constructTextDecoder), loadReaderShared: vi.fn(loadReaderShared) };
});

// ── Constants ────────────────────────────────────────────────────────────────────────────────────────────────────────

const UNIT_SEPARATOR = '\u{1F}';

// Only read by 'loadTool', which these tests never reach.
const TOOL_CONFIGS: ToolConfig[] = [
    {
        description: {},
        firstCreatedAt: null,
        icon: null,
        iconDark: null,
        id: 'dpuse-tool-iconv-lite-decoder',
        label: {},
        lastUpdatedAt: null,
        status: null,
        statusId: null,
        typeId: 'tool',
        vendorAccountURL: null,
        vendorDocumentationURL: null,
        vendorHomeURL: null,
        version: '1.0.0'
    }
];

// ── Tests ────────────────────────────────────────────────────────────────────────────────────────────────────────────

// The preview's text as the bytes the parser is given, in UTF-8 unless a test says otherwise.
function parsePreview(text: string | Uint8Array, valueDelimiterIds: ValueDelimiterId[], isComplete = false, encodingId = 'utf-8'): ReturnType<Tool['parsePreview']> {
    const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
    return new Tool(TOOL_CONFIGS).parsePreview(bytes, { dataFormatId: 'dtv', encodingId, isComplete, valueDelimiterIds });
}

function streamOf(content: string | Uint8Array): ReadableStream<Uint8Array> {
    return new ReadableStream<Uint8Array>({
        start(controller): void {
            controller.enqueue(typeof content === 'string' ? new TextEncoder().encode(content) : content);
            controller.close();
        }
    });
}

function buildStreamOptions(overrides: Partial<ParseStreamOptions> = {}): ParseStreamOptions {
    return { abortSignal: new AbortController().signal, chunkSize: undefined, dataFormatId: 'dtv', encodingId: 'utf-8', valueDelimiterId: ',', ...overrides };
}

// Reads a parse through, keeping each chunk and the summary it ends with.
async function readParse(stream: ReadableStream<Uint8Array>, options: ParseStreamOptions): Promise<{ chunks: ParsedRecordsChunk[]; summary: ParseStreamSummary }> {
    const parsing = new Tool(TOOL_CONFIGS).parseStream(stream, options);
    const chunks: ParsedRecordsChunk[] = [];
    let result = await parsing.next();
    while (result.done !== true) {
        chunks.push(result.value);
        result = await parsing.next();
    }
    return { chunks, summary: result.value };
}

// Reads an audit through, keeping the number of records each chunk held and the audit it ends with.
async function readAudit(stream: ReadableStream<Uint8Array>, options: AuditStreamOptions): Promise<{ recordCounts: number[]; streamAudit: StreamAudit }> {
    const auditing = new Tool(TOOL_CONFIGS).auditStream(stream, options);
    const recordCounts: number[] = [];
    let result = await auditing.next();
    while (result.done !== true) {
        recordCounts.push(result.value.recordCount);
        result = await auditing.next();
    }
    return { recordCounts, streamAudit: result.value };
}

describe('Tool', () => {
    describe('parsePreview', () => {
        it('leaves out the record a preview cut short stops part way through, without an issue', async () => {
            const cutShort = await parsePreview('1,a\n2,b\n3,c', [','], false);
            const whole = await parsePreview('1,a\n2,b\n3,c', [','], true);

            expect(cutShort.parsedRecords).toEqual([
                ['1', 'a'],
                ['2', 'b']
            ]);
            expect(cutShort.issues).toEqual([]);
            expect(whole.parsedRecords).toEqual([
                ['1', 'a'],
                ['2', 'b'],
                ['3', 'c']
            ]);
        });

        it('keeps every record of a preview cut short at a line ending', async () => {
            const result = await parsePreview('1,a\n2,b\n', [','], false);

            expect(result.parsedRecords).toEqual([
                ['1', 'a'],
                ['2', 'b']
            ]);
        });

        it('decodes the preview with the encoding it was read in, as parseStream does', async () => {
            const result = await parsePreview(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x31, 0x0a]), [','], true, 'windows-1252'); // 'café,1' in windows-1252.

            expect(result.parsedRecords).toEqual([['café', '1']]);
        });

        it('decodes a preview in an encoding the browser cannot read with the shared decoder, handing it the tool configs', async () => {
            const result = await parsePreview(new Uint8Array([0x63, 0x61, 0x66, 0x82, 0x2c, 0x31, 0x0a]), [','], true, 'cp850'); // 'café,1' in cp850.

            expect(constructTextDecoder).toHaveBeenLastCalledWith('cp850', TOOL_CONFIGS);
            expect(result.parsedRecords).toEqual([['café', '1']]);
        });

        it('detects the value delimiter that splits every record evenly', async () => {
            const result = await parsePreview('name;age\nAda;36\nGrace;85\n', [',', ';', '\t']);

            expect(result.valueDelimiterId).toBe(';');
            expect(result.parsedRecords).toEqual([
                ['name', 'age'],
                ['Ada', '36'],
                ['Grace', '85']
            ]);
        });

        // The unit separator's id is the text '0x1F', so the parser must be given the character itself.
        it('splits values on the unit separator character', async () => {
            const result = await parsePreview(`name${UNIT_SEPARATOR}age\nAda${UNIT_SEPARATOR}36\n`, ['0x1F']);

            expect(result.valueDelimiterId).toBe('0x1F');
            expect(result.parsedRecords).toEqual([
                ['name', 'age'],
                ['Ada', '36']
            ]);
        });

        it.each([
            ['prose with commas in some lines', 'The quick brown fox.\nIt jumped, then ran, then hid.\nThe end.\nNothing more to say, really.\n'],
            ['a single column of values', 'Ada\nGrace\nKatherine\n'],
            ['empty text', '']
        ])('reports %s as not delimited', async (_description, text) => {
            const result = await parsePreview(text, [',', ';', '\t']);

            expect(result.valueDelimiterId).toBeUndefined();
        });

        it('allows a few ragged rows in delimited text', async () => {
            const result = await parsePreview('name,age,city\nAda,36,London\nGrace,85\nKatherine,101,Hampton\n', [',', ';']);

            expect(result.valueDelimiterId).toBe(',');
        });

        it('keeps the records of text that is not delimited, so it can still be shown as a table', async () => {
            const result = await parsePreview('Ada\nGrace\n', [',']);

            expect(result.valueDelimiterId).toBeUndefined();
            expect(result.parsedRecords).toEqual([['Ada'], ['Grace']]);
        });

        it('reads a quote inside a value that is not quoted as part of the value', async () => {
            const result = await parsePreview('a,b\nab"c,1\n', [',', ';']);

            expect(result.issues).toEqual([]);
            expect(result.valueDelimiterId).toBe(',');
            expect(result.parsedRecords).toEqual([
                ['a', 'b'],
                ['ab"c', '1']
            ]);
        });

        it('reports a quote error that every delimiter meets as an issue, keeping the records it could read', async () => {
            const result = await parsePreview('a,b\n"x"y",1\n', [',', ';'], true);

            expect(result.issues).toHaveLength(1);
            expect(result.issues[0]).toMatchObject({ id: 'CSV_INVALID_CLOSING_QUOTE', lineNumber: 2, severityId: 'warning' });
            expect(result.issues[0]?.message).toMatch(/Trailing quote on quoted field is malformed/);
            expect(result.parsedRecords).toEqual([['a', 'b']]);
        });

        it('reports every record it cannot read, not just the first', async () => {
            const result = await parsePreview('a,b\n"a"b",1\nx,y\n"d"e",2\n', [',']);

            expect(result.issues.map((issue) => issue.lineNumber)).toEqual([2, 4]);
            expect(result.parsedRecords).toEqual([
                ['a', 'b'],
                ['x', 'y']
            ]);
        });

        it('reports no issues for text that parses cleanly', async () => {
            const result = await parsePreview('name;age\nAda;36\n', [',', ';']);

            expect(result.issues).toEqual([]);
        });

        it('rules out a delimiter whose parse fails', async () => {
            const result = await parsePreview('"x,y";1\n"z,w";2\n', [',', ';']);

            expect(result.valueDelimiterId).toBe(';');
            expect(result.parsedRecords).toEqual([
                ['x,y', '1'],
                ['z,w', '2']
            ]);
        });

        it('keeps the records before a quoted value cut off at the end of the preview', async () => {
            const result = await parsePreview('a,b\n1,2\n3,"multi\nline', [',']);

            expect(result.issues).toEqual([]);
            expect(result.valueDelimiterId).toBe(',');
            expect(result.parsedRecords).toEqual([
                ['a', 'b'],
                ['1', '2']
            ]);
        });

        it('reports a quote still open at the end of a whole file', async () => {
            const result = await parsePreview('a,b\n1,2\n3,"never closed\n', [','], true);

            expect(result.issues).toHaveLength(1);
            expect(result.issues[0]).toMatchObject({ id: 'CSV_QUOTE_NOT_CLOSED', lineNumber: 3, severityId: 'error' });
            expect(result.issues[0]?.message).toMatch(/Quoted field unterminated/);
        });

        it('reports a quote never closed from the line its value starts on to where parsing gave up', async () => {
            const result = await parsePreview('a,b\n1,2\n3,"multi\nline\n4,5\n', [','], true);

            expect(result.issues).toHaveLength(1);
            expect(result.issues[0]).toMatchObject({ endLineNumber: 5, id: 'CSV_QUOTE_NOT_CLOSED', lineNumber: 3 });
        });

        it('reports a closing quote followed by other characters, with the text from where its value starts', async () => {
            const result = await parsePreview('a,b\n1,"x"y\n', [','], true);

            expect(result.issues[0]).toMatchObject({ id: 'CSV_INVALID_CLOSING_QUOTE', lineNumber: 2, value: 'x"y' });
        });

        it('reports the quote left open after an invalid closing quote from the line that quote is on', async () => {
            const result = await parsePreview('a,b\n1,"x" y\n2,3\n4,5\n', [','], true);

            expect(result.issues).toHaveLength(2);
            expect(result.issues[0]).toMatchObject({ endLineNumber: undefined, id: 'CSV_INVALID_CLOSING_QUOTE', lineNumber: 2 });
            expect(result.issues[1]).toMatchObject({ endLineNumber: 4, id: 'CSV_QUOTE_NOT_CLOSED', lineNumber: 2 });
        });

        it('cuts a long value short', async () => {
            const result = await parsePreview(`a\n"${'x'.repeat(60)}"y"\n`, [',']);

            expect(result.issues[0]?.value).toBe(`${'x'.repeat(50)}…`);
        });

        // Papa Parse does not say whether a value was quoted, so an empty quoted value cannot be kept apart.
        it('reads an empty value as null, quoted or not, and keeps spaces as written', async () => {
            const result = await parsePreview('"",, ,"a"\n', [',']);

            expect(result.parsedRecords[0]).toEqual([null, null, ' ', 'a']);
        });

        it.each([
            ['\r\n', 'a\r\nb\r\nc'],
            ['\n', 'a\nb\nc'],
            ['\r', 'a\rb\rc']
        ])('detects %j as the record delimiter', async (recordDelimiterId, text) => {
            const result = await parsePreview(text, [',']);
            expect(result.recordDelimiterId).toBe(recordDelimiterId);
        });
    });

    describe('parseStream', () => {
        it('reads with a value delimiter the user typed, however many characters it has', async () => {
            const { chunks } = await readParse(streamOf('a||b\n1||2|3\n'), buildStreamOptions({ valueDelimiterId: constructOtherValueDelimiterId('||') }));

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([
                ['a', 'b'],
                ['1', '2|3']
            ]);
        });

        it('skips a record with a malformed closing quote and reports it with its line and value, then reads on', async () => {
            const { chunks, summary } = await readParse(streamOf('a,b\n"ab"c",1\n2,ok\n'), buildStreamOptions({ chunkSize: 10 }));

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([
                ['a', 'b'],
                ['2', 'ok']
            ]);
            expect(summary).toMatchObject({ issueCount: 1, lineCount: 4, recordCount: 2 });
            expect(summary.issues).toEqual([expect.objectContaining({ id: 'CSV_INVALID_CLOSING_QUOTE', lineNumber: 2, severityId: 'warning', value: 'ab"c",1' })]);
        });

        it('reports a quote that is never closed from the line its value starts on to the end of the text', async () => {
            const { chunks, summary } = await readParse(streamOf('a,b\n1,"x\n2,ok\n'), buildStreamOptions());

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([['a', 'b']]);
            expect(summary.issues).toEqual([expect.objectContaining({ id: 'CSV_QUOTE_NOT_CLOSED', lineNumber: 2 })]);
            expect(summary.issues[0]?.endLineNumber).toBeGreaterThan(2);
        });

        it('counts every record it skips and keeps the first 100 issues', async () => {
            const badRecords = Array.from({ length: 130 }, (_value, index) => `${String(index)},"a"b"\n`).join('');

            const { summary } = await readParse(streamOf(`x,y\n${badRecords}1,2\n`), buildStreamOptions());

            expect(summary).toMatchObject({ issueCount: 130, recordCount: 2 });
            expect(summary.issues).toHaveLength(100);
            expect(summary.issues.at(-1)).toMatchObject({ lineNumber: 101 });
        });

        it('counts the characters decoding put in place of bytes that are not text', async () => {
            const stream = new ReadableStream<Uint8Array>({
                start(controller): void {
                    controller.enqueue(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0xe9, 0x0a])); // 'café,é' in Windows-1252, read as UTF-8.
                    controller.close();
                }
            });

            const { summary } = await readParse(stream, buildStreamOptions());
            const { summary: cleanSummary } = await readParse(streamOf('café,é\n'), buildStreamOptions());

            expect(summary.replacementCharacterCount).toBe(2);
            expect(cleanSummary.replacementCharacterCount).toBe(0);
        });

        it('streams records in chunks of the requested size, then summarises them', async () => {
            const { chunks, summary } = await readParse(streamOf('a,b\n1,2\n3,4\n5,6\n'), buildStreamOptions({ chunkSize: 2 }));

            expect(chunks.map((chunk) => chunk.typeId)).toEqual(['parsingRecordArray', 'parsingRecordArray']);
            expect(chunks.map((chunk) => chunk.records)).toEqual([
                [
                    ['a', 'b'],
                    ['1', '2']
                ],
                [
                    ['3', '4'],
                    ['5', '6']
                ]
            ]);
            expect(summary).toEqual({
                byteCount: 16,
                commentLineCount: 0,
                emptyLineCount: 1,
                issueCount: 0,
                issues: [],
                lineCount: 5,
                nonUniformRecordCount: 0,
                recordCount: 4,
                replacementCharacterCount: 0
            });
        });

        it('waits for the parser to take more text when one chunk overfills it, then reads every record', async () => {
            const recordCount = 50_000; // About 0.5 MB in one chunk, far past the parser's 16 KB buffer, so writing it returns false.

            const { chunks, summary } = await readParse(streamOf('1,2\n'.repeat(recordCount)), buildStreamOptions());

            expect(chunks.reduce((total, chunk) => total + chunk.records.length, 0)).toBe(recordCount);
            expect(summary.recordCount).toBe(recordCount);
        });

        it('reads a piece larger than a slice, with a character split between slices', async () => {
            const value = 'é'.repeat(300_000); // 600,000 bytes, so a slice of 1,048,576 bytes ends inside the second record's 'é'.

            const { chunks } = await readParse(streamOf(`${value}\n${value}\n${value}\n`), buildStreamOptions());

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([[value], [value], [value]]);
        });

        // Each piece ends part way through a record, so the record held back from one piece must be read with the next.
        it('reads records cut between pieces as it reads them in one piece', async () => {
            const text = 'a,b\r\n1,"multi\r\nline"\r\n22,"x,y"\r\n333,4\r\n';
            const pieces = ['a,b\r', '\n1,"mul', 'ti\r\nline"\r\n2', '2,"x', ',y"\r\n33', '3,4\r\n'];
            const stream = new ReadableStream<Uint8Array>({
                start(controller): void {
                    for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
                    controller.close();
                }
            });

            const { chunks, summary } = await readParse(stream, buildStreamOptions());
            const { chunks: wholeChunks, summary: wholeSummary } = await readParse(streamOf(text), buildStreamOptions());

            expect(pieces.join('')).toBe(text);
            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([
                ['a', 'b'],
                ['1', 'multi\r\nline'],
                ['22', 'x,y'],
                ['333', '4']
            ]);
            expect(chunks.flatMap((chunk) => chunk.records)).toEqual(wholeChunks.flatMap((chunk) => chunk.records));
            expect(summary).toEqual(wholeSummary);
            expect(summary).toMatchObject({ emptyLineCount: 1, lineCount: 6, recordCount: 4 });
        });

        it('splits values with the delimiter it is given', async () => {
            const { chunks } = await readParse(streamOf('a;b\n1;2\n'), buildStreamOptions({ valueDelimiterId: ';' }));

            expect(chunks.map((chunk) => chunk.records)).toEqual([
                [
                    ['a', 'b'],
                    ['1', '2']
                ]
            ]);
        });

        // Papa Parse does not say whether a value was quoted, so an empty quoted value cannot be kept apart.
        it('reads an empty value as null, quoted or not, and keeps spaces as written', async () => {
            const { chunks } = await readParse(streamOf('"",, ,"a"\n'), buildStreamOptions());

            expect(chunks[0]?.records[0]).toEqual([null, null, ' ', 'a']);
        });

        // 'macroman' is jschardet's 'MacRoman' in lower case; browsers only decode it as 'macintosh', where 0x8e is
        // 'é'.
        it('decodes with the browser name for the encoding id', async () => {
            const macRomanBytes = new Uint8Array([0x63, 0x61, 0x66, 0x8e, 0x2c, 0x31, 0x0a]); // 'café,1' and a line break.

            const { chunks } = await readParse(streamOf(macRomanBytes), buildStreamOptions({ chunkSize: 10, encodingId: 'macroman' }));

            expect(chunks.map((chunk) => chunk.records)).toEqual([[['café', '1']]]);
        });

        it('decodes an encoding the browser cannot read with the shared decoder, handing it the tool configs', async () => {
            const cp850Bytes = new Uint8Array([0x63, 0x61, 0x66, 0x82, 0x2c, 0x31, 0x0a]); // 'café,1' and a line break.

            const { chunks } = await readParse(streamOf(cp850Bytes), buildStreamOptions({ chunkSize: 10, encodingId: 'cp850' }));

            expect(constructTextDecoder).toHaveBeenLastCalledWith('cp850', TOOL_CONFIGS);
            expect(chunks.map((chunk) => chunk.records)).toEqual([[['café', '1']]]);
        });

        it('counts records with a different number of values rather than failing, so an audit can report them', async () => {
            const { summary } = await readParse(streamOf('a,b\n1,2,3\n4,5\n'), buildStreamOptions());

            expect(summary).toMatchObject({ nonUniformRecordCount: 1, recordCount: 3 });
        });

        it('reads no further until the next chunk is asked for', async () => {
            const encoder = new TextEncoder();
            const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
                controller.enqueue(encoder.encode('1\n2\n'));
            });
            const parsing = new Tool(TOOL_CONFIGS).parseStream(new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 }), buildStreamOptions({ chunkSize: 2 }));

            await parsing.next();
            const pullCount = pull.mock.calls.length;
            await new Promise((resolve) => setTimeout(resolve, 20));

            expect(pull).toHaveBeenCalledTimes(pullCount);
            await parsing.return({} as ParseStreamSummary);
        });

        it('cancels the stream when the receiver stops before the end', async () => {
            const cancel = vi.fn();
            const stream = new ReadableStream<Uint8Array>({
                start(controller): void {
                    controller.enqueue(new TextEncoder().encode('a\nb\nc\n')); // Then never ends.
                },
                cancel
            });

            const parsing = new Tool(TOOL_CONFIGS).parseStream(stream, buildStreamOptions({ chunkSize: 1 }));
            for await (const chunk of parsing) {
                expect(chunk.records).toEqual([['a']]);
                break; // Stops after the first chunk, as a store does when its write fails.
            }

            expect(cancel).toHaveBeenCalled();
        });

        it('hands over a new array for each chunk, so a receiver can keep one', async () => {
            const { chunks } = await readParse(streamOf('a\nb\nc\nd\ne\n'), buildStreamOptions({ chunkSize: 1 }));

            expect(chunks.map((chunk) => chunk.records)).toEqual([[['a']], [['b']], [['c']], [['d']], [['e']]]);
        });

        it('rejects with the stream’s failure, and leaves no error unhandled when it then cancels the stream', async () => {
            const stream = new ReadableStream<Uint8Array>({
                pull(controller): void {
                    controller.enqueue(new TextEncoder().encode('a\nb\n'));
                    controller.error(new Error('The download stopped.'));
                }
            });

            await expect(readParse(stream, buildStreamOptions({ chunkSize: 1 }))).rejects.toThrow('The download stopped.');
        });

        it('leaves no error unhandled when the read is stopped and the stream fails to cancel', async () => {
            const stream = new ReadableStream<Uint8Array>({
                start(controller): void {
                    controller.enqueue(new TextEncoder().encode('a\nb\n')); // Then never ends.
                },
                cancel(): void {
                    throw new Error('Cancel failed.');
                }
            });
            const abortController = new AbortController();
            const parsing = new Tool(TOOL_CONFIGS).parseStream(stream, buildStreamOptions({ abortSignal: abortController.signal, chunkSize: 1 }));

            await parsing.next();
            abortController.abort(new Error('Stopped.'));

            await expect(parsing.next()).rejects.toThrow('Stopped.');
        });

        it('reads an empty stream as no records', async () => {
            const { chunks, summary } = await readParse(streamOf(''), buildStreamOptions());

            expect(chunks).toEqual([]);
            expect(summary.recordCount).toBe(0);
        });

        it('rejects with the signal’s reason when the operation is aborted before it starts reading', async () => {
            const abortController = new AbortController();
            abortController.abort(new Error('Stopped.'));

            await expect(readParse(streamOf('a,b\n'), buildStreamOptions({ abortSignal: abortController.signal }))).rejects.toThrow('Stopped.');
        });

        it('rejects with the signal’s reason and cancels the stream when aborted while reading, even if the stream is not tied to the signal', async () => {
            const cancel = vi.fn();
            const stream = new ReadableStream<Uint8Array>({
                start(controller): void {
                    controller.enqueue(new TextEncoder().encode('a,b\n1,2\n')); // Then never ends.
                },
                cancel
            });
            const abortController = new AbortController();
            const parsing = new Tool(TOOL_CONFIGS).parseStream(stream, buildStreamOptions({ abortSignal: abortController.signal, chunkSize: 1 }));

            await parsing.next();
            abortController.abort(new Error('Stopped.'));

            await expect(parsing.next()).rejects.toThrow('Stopped.');
            expect(cancel).toHaveBeenCalled();
        });
    });

    describe('reading settings', () => {
        it('reads with the quote character chosen, and with none', async () => {
            const singleQuote = { ...DEFAULT_DELIMITED_TEXT_READING_CONFIG, quoteCharacter: "'" };
            const noQuote = { ...DEFAULT_DELIMITED_TEXT_READING_CONFIG, quoteCharacter: '' };

            const { chunks: singleQuoteChunks } = await readParse(streamOf("'a,b',\"c\n"), buildStreamOptions({ delimitedTextReadingConfig: singleQuote }));
            const { chunks: noQuoteChunks, summary } = await readParse(streamOf('"a,b"\n1,2"\n'), buildStreamOptions({ delimitedTextReadingConfig: noQuote }));

            expect(singleQuoteChunks.flatMap((chunk) => chunk.records)).toEqual([['a,b', '"c']]);
            expect(noQuoteChunks.flatMap((chunk) => chunk.records)).toEqual([
                ['"a', 'b"'],
                ['1', '2"']
            ]);
            expect(summary.issueCount).toBe(0);
        });

        it('reads a quote written after the escape character chosen as part of its value', async () => {
            const delimitedTextReadingConfig = { ...DEFAULT_DELIMITED_TEXT_READING_CONFIG, escapeCharacter: '\\' };

            const { chunks } = await readParse(streamOf('"a\\"b",c\n'), buildStreamOptions({ delimitedTextReadingConfig }));

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([['a"b', 'c']]);
        });

        it('leaves out and counts the lines that start with the comment character, however the text is split into pieces', async () => {
            const delimitedTextReadingConfig = { ...DEFAULT_DELIMITED_TEXT_READING_CONFIG, commentCharacter: '#' };
            const stream = new ReadableStream<Uint8Array>({
                start(controller): void {
                    for (const piece of ['#x\na,b\n#', 'y\n1,2\n', '#z']) controller.enqueue(new TextEncoder().encode(piece));
                    controller.close();
                }
            });

            const { chunks, summary } = await readParse(stream, buildStreamOptions({ delimitedTextReadingConfig }));

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([
                ['a', 'b'],
                ['1', '2']
            ]);
            expect(summary).toMatchObject({ commentLineCount: 3, recordCount: 2 });
        });

        it('stops at the record limit, says the item was not read whole, and reads no more of the stream', async () => {
            let pullCount = 0;
            const stream = new ReadableStream<Uint8Array>({
                pull(controller): void {
                    pullCount++;
                    controller.enqueue(new TextEncoder().encode('a,b\n1,2\n3,4\n'));
                }
            });
            const delimitedTextReadingConfig = { ...DEFAULT_DELIMITED_TEXT_READING_CONFIG, recordLimit: 2 };

            const { chunks, summary } = await readParse(stream, buildStreamOptions({ delimitedTextReadingConfig }));

            expect(chunks.flatMap((chunk) => chunk.records)).toEqual([
                ['a', 'b'],
                ['1', '2']
            ]);
            expect(summary).toMatchObject({ isComplete: false, recordCount: 2 });
            expect(pullCount).toBeLessThanOrEqual(2);
        });

        it('reads a preview with the same settings', async () => {
            const delimitedTextReadingConfig = { ...DEFAULT_DELIMITED_TEXT_READING_CONFIG, commentCharacter: '#', quoteCharacter: "'", recordLimit: 2 };
            const bytes = new TextEncoder().encode("#x\n'a;b';c\n1;2\n3;4\n5;");

            const preview = await new Tool(TOOL_CONFIGS).parsePreview(bytes, {
                dataFormatId: 'dtv',
                delimitedTextReadingConfig,
                encodingId: 'utf-8',
                isComplete: false,
                valueDelimiterIds: [',', ';']
            });

            expect(preview).toMatchObject({
                issues: [],
                parsedRecords: [
                    ['a;b', 'c'],
                    ['1', '2']
                ],
                valueDelimiterId: ';'
            });
        });
    });

    describe('auditStream', () => {
        const completeOptions: CompleteStreamAuditOptions = {
            countsLeadingRecord: false,
            dateOrderId: 'dayFirst',
            decimalSeparatorId: '.',
            declaredColumnConfigs: undefined,
            labels: []
        };

        it('audits the records it reads with the shared reader library, and hands back the audit with its summary', async () => {
            const { recordCounts, streamAudit } = await readAudit(streamOf('Name,Amount\nAnn,1.5\nBob,2\n'), { ...buildStreamOptions(), hasHeaders: undefined });

            expect(loadReaderShared).toHaveBeenCalledWith(TOOL_CONFIGS);
            expect(recordCounts.reduce((total, recordCount) => total + recordCount, 0)).toBe(3);
            expect(streamAudit.leadingRecord).toEqual(['Name', 'Amount']); // Held back for the caller to decide whether it is a header.
            expect(streamAudit.summary).toMatchObject({ issueCount: 0, recordCount: 3 });
            expect(streamAudit.summary.auditDuration).toBeGreaterThanOrEqual(0); // Timed apart from the read, so the caller can count it as auditing.

            const { columns, dataRecordCount } = streamAudit.complete({ ...completeOptions, labels: ['Name', 'Amount'] });

            expect(dataRecordCount).toBe(2);
            expect(columns.map(({ dataTypeId }) => dataTypeId)).toEqual(['string', 'numeric']);
        });

        it('counts the first record as data for an item known to have no header', async () => {
            const { streamAudit } = await readAudit(streamOf('1\n2\n'), { ...buildStreamOptions(), hasHeaders: false });

            expect(streamAudit.leadingRecord).toBeUndefined();
            expect(streamAudit.complete(completeOptions)).toMatchObject({ columns: [{ validValueCount: 2 }], dataRecordCount: 2 });
        });

        it('hands back the summary parseStream gives the same text, with a record it could not read', async () => {
            const text = 'a,b\nab"c,1\n2,ok\n';
            const { summary } = await readParse(streamOf(text), buildStreamOptions());

            const { streamAudit } = await readAudit(streamOf(text), { ...buildStreamOptions(), hasHeaders: undefined });

            expect(streamAudit.summary).toMatchObject(summary);
        });

        it('rejects with the signal’s reason when the operation is aborted before it starts reading', async () => {
            const abortController = new AbortController();
            abortController.abort(new Error('Stopped.'));

            await expect(readAudit(streamOf('a,b\n'), { ...buildStreamOptions({ abortSignal: abortController.signal }), hasHeaders: undefined })).rejects.toThrow('Stopped.');
        });
    });
});
