# DPUse Papa Parse CSV Parser Tool

<!-- OPENING_START -->

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/actions/workflows/ci.yml)
[![CodeQL](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/actions/workflows/codeql.yml/badge.svg)](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/security/code-scanning)
![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdpuse%2Fdpuse-tool-papaparse-csv-parser%2Fmain%2Fcode-health-reports%2Fvitest%2Fbadge.json)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=dpuse_dpuse-tool-papaparse-csv-parser&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=dpuse_dpuse-tool-papaparse-csv-parser)
[![DPUse version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fapi.dpuse.app%2Fconfigs%2Fdpuse-tool-papaparse-csv-parser&query=%24.data.version&prefix=v&label=DPUse&color=blue)](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/releases/latest)

...

[Report a Vulnerability](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/security/advisories/new) · [Open an Issue](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/issues)

## About DPUse

DPUse (Data Positioning & Use) is a browser-based app that gathers your data and puts it in context. You can then explore it through ready-made presentations or follow recipes to build your own data apps.

Read more in [About DPUse](https://www.dpuse.app/guide/getting-started/what-is-dpuse).

## Introduction

...

<!-- OPENING_END -->

<!-- USAGE_START -->

## Usage

This tool is automatically uploaded to the DPUse Engine cloud once released and becomes instantly available to all new browser app instances, with existing instances notified of the update.

You may view or clone this repository for your own purposes, such as building a new, similar tool, though there is currently no process to accept third-party tools into DPUse at this stage.

```bash
git clone https://github.com/dpuse/dpuse-tool-papaparse-csv-parser.git
cd dpuse-tool-papaparse-csv-parser
npm install
```

_Requires [Node.js](https://nodejs.org/) 26 or later, [npm](https://www.npmjs.com/) 12 or later, and [TypeScript](https://www.typescriptlang.org/) 6.0.3 or a later 6.0 release. Later versions, including TypeScript 7, are not supported yet._

This repository is managed using the common set of actions provided by [@dpuse/dpuse-development](https://github.com/dpuse/dpuse-development). See the `scripts` block in [package.json](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/blob/main/package.json) for details.

### Release Status

DPUse is a new product, and this tool is a release candidate: complete and in use across DPUse, but not yet at its first stable release.

Every release is listed on the [Releases](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/releases) page.

<!-- USAGE_END -->

<!-- DEPENDENCY_LICENSES_START -->

## Dependency Licenses

License data is updated each time `npm run document` is run, using [CycloneDX](https://github.com/CycloneDX/cyclonedx-node-npm). The following table lists every package whose code, styles or assets are included in this project's build, as recorded by the build itself. Modules loaded at run time are not included; each documents its own. These dependencies have been checked and confirmed to use MIT, all of which allow commercial use. All are used as published. Where the build has to adjust a dependency so it can be bundled, the adjustment only affects how its files are located and loaded, never what the code does. Developers cloning this repository should independently verify development dependencies.

| Dependency                                                   | Version | License(s) | Document                                                                                                                                 |
| :----------------------------------------------------------- | :-----: | :--------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| [@dpuse/dpuse-shared](https://github.com/dpuse/dpuse-shared) | 1.0.292 | MIT        | [LICENSE](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/blob/main/licenses/downloads/@dpuse/dpuse-shared@1.0.292-LICENSE.txt) |
| [papaparse](https://github.com/mholt/PapaParse)              |  5.7.2  | MIT        | [LICENSE](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/blob/main/licenses/downloads/papaparse@5.7.2-LICENSE.txt)             |
| [valibot](https://github.com/open-circle/valibot)            |  1.6.0  | MIT        | [LICENSE](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/blob/main/licenses/downloads/valibot@1.6.0-LICENSE.txt)               |

### Dependency Tree

The dependency tree below shows how each package in the table above is reached — direct and transitive — along with its installed version, release date, and update status. A package that does not ship itself, such as one whose parts are bundled separately, is left out and what ships beneath it is shown in its place. Packages flagged ❗ have a newer version available; ⚠️ indicates a package that hasn't been updated in the last 6 months or longer. Neither flag necessarily indicates a problem: we let new releases stabilise before upgrading, and some packages are mature and stable (have limited or no dependencies), so they require no active development.

- **[@dpuse/dpuse-shared](https://github.com/dpuse/dpuse-shared)** 1.0.292 — this month: 2026-12-25
    - **[valibot](https://github.com/open-circle/valibot)** 1.6.0 — this month: 2026-12-04
- **[papaparse](https://github.com/mholt/PapaParse)** 5.7.2 — this month: 2026-12-14

<!-- DEPENDENCY_LICENSES_END -->

<!-- BUNDLE_START -->

## Bundle Analysis

This report is updated with each release, from the bundle the release builds, using [Sonda](https://sonda.dev/), which analyses final source maps to reveal the actual effects of tree-shaking and minification rather than relying on pre-build estimates.

_Note: Sonda's Vite reports currently exclude CSS files, since Vite does not generate source maps for CSS._

| Chunk/Module/File                                                     | Composition                                                                                    |
| :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| **dist/dpuse-tool-papaparse-csv-parser.es.js**                        | 57.0&nbsp;kB&nbsp;·&nbsp;gzip&nbsp;14.9&nbsp;kB&nbsp;·&nbsp;100.0%&nbsp;of&nbsp;the&nbsp;build |
| &nbsp;&nbsp;&nbsp;&nbsp;@dpuse/dpuse-shared → dist/dpuse-shared.es.js | `█████████░░░░░░░░░░░`&nbsp;45.3%&nbsp;·&nbsp;25.8&nbsp;kB                                     |
| &nbsp;&nbsp;&nbsp;&nbsp;papaparse → papaparse.min.js                  | `████████░░░░░░░░░░░░`&nbsp;38.1%&nbsp;·&nbsp;21.7&nbsp;kB                                     |
| &nbsp;&nbsp;&nbsp;&nbsp;src → index.ts                                | `█░░░░░░░░░░░░░░░░░░░`&nbsp;6.0%&nbsp;·&nbsp;3.4&nbsp;kB                                       |
| &nbsp;&nbsp;&nbsp;&nbsp;(bundler output, whitespace & JSON)           | `██░░░░░░░░░░░░░░░░░░`&nbsp;10.6%&nbsp;·&nbsp;6.0&nbsp;kB                                      |

Bars show each row's share of its output file.

(bundler output, whitespace & JSON) = bytes Sonda can't trace to a source file: whitespace (indentation and line breaks), code the bundler generates (region comments, the combined import/export lines, its small runtime helper and wrappers), and imported JSON such as `config.json`, which the bundler doesn't map. The JSON and the generated code are real bytes that ship; the whitespace mostly disappears once compressed.

<!-- BUNDLE_END -->

<!-- QUALITY_SECURITY_START -->

## Quality & Security

This section is updated each time `npm run document` is run. Settings come from the repository's workflow files and GitHub. Test coverage and the Fallow score are measured at the same time.

### Testing

| Check                | Status | What it does                                                                                                                                                                                             |
| :------------------- | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit tests           | ✅ On  | [Vitest](https://vitest.dev) runs the unit tests. Part of the [CI workflow](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/actions/workflows/ci.yml) on every push and pull request to `main`. |
| Property-based tests | ❌ Off | [fast-check](https://fast-check.dev) runs many random inputs per test to find edge cases, alongside the unit tests.                                                                                      |
| Test coverage        | ✅ On  | [Vitest's V8 coverage](https://vitest.dev/guide/coverage) measures the share of source lines the unit tests run.                                                                                         |

### Code Quality

| Check         | Status | What it does                                                                                                                                                                                                                                                                                                                     |
| :------------ | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linting       | ✅ On  | [ESLint](https://eslint.org) checks the code for errors and style problems, and the [TypeScript](https://www.typescriptlang.org/) compiler type-checks the whole project. Part of the [CI workflow](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/actions/workflows/ci.yml) on every push and pull request to `main`. |
| Code analysis | ✅ On  | [SonarCloud](https://sonarcloud.io) checks every push for bugs, code smells and vulnerabilities.                                                                                                                                                                                                                                 |

### Security Analysis

| Check           | Status | What it does                                                                                                                                                                                                      |
| :-------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Push protection | ❌ Off | [GitHub push protection](https://docs.github.com/en/code-security/secret-scanning/push-protection-for-repositories-and-organizations) blocks pushes that contain credentials.                                     |
| Static analysis | ✅ On  | [GitHub CodeQL](https://codeql.github.com) scans GitHub Actions and JavaScript/TypeScript for security vulnerabilities, using the extended security queries, on every push and pull request to `main` and weekly. |
| Secret scanning | ❌ Off | [GitHub secret scanning](https://docs.github.com/en/code-security/secret-scanning) detects credentials, such as API keys and tokens, committed to the repository.                                                 |

### Dependencies

| Check               | Status | What it does                                                                                                                                                                                                                                                                                                                           |
| :------------------ | :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vulnerability audit | ✅ On  | [npm audit](https://docs.npmjs.com/cli/commands/npm-audit) fails when a shipped dependency has any known vulnerability, or a development dependency has a high or critical one. Part of the [CI workflow](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/actions/workflows/ci.yml) on every push and pull request to `main`. |
| Supply chain risk   | ✅ On  | [Socket.dev](https://socket.dev) flags malicious packages, typosquatting and suspicious behaviour that may not yet have a CVE.                                                                                                                                                                                                         |
| Security alerts     | ❌ Off | [GitHub Dependabot](https://docs.github.com/en/code-security/dependabot) alerts when a dependency has a known vulnerability, using the GitHub Advisory Database.                                                                                                                                                                       |
| Dependency updates  | ❌ Off | [GitHub Dependabot](https://docs.github.com/en/code-security/dependabot) can open pull requests for new and vulnerable dependency versions. Dependencies are updated by hand with `npm run check` instead.                                                                                                                             |

### OpenSSF 🚧

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/dpuse/dpuse-tool-papaparse-csv-parser/badge)](https://scorecard.dev/viewer/?uri=github.com/dpuse/dpuse-tool-papaparse-csv-parser)

This project is working towards the [OpenSSF Best Practices](https://www.bestpractices.dev) Passing badge, a self-certification covering security policy, vulnerability reporting, build processes, code quality, and more. Currently the [OpenSSF Scorecard](https://scorecard.dev) provides an independent automated assessment of the project's security practices and is an ongoing area of improvement.

### Reporting Vulnerabilities

Please do not open public GitHub issues for security vulnerabilities. See [SECURITY.md](./SECURITY.md) for how to report one privately, the full disclosure policy, and expected response times.

<!-- QUALITY_SECURITY_END -->

<!-- CONTRIBUTING_LICENSE_START -->

## Contributing

This repository is maintained solely by its owner and does not, at present, accept external contributions.

For security vulnerabilities, see [Reporting Vulnerabilities](#reporting-vulnerabilities). For bugs, inconsistencies, or other feedback, [open a GitHub issue](https://github.com/dpuse/dpuse-tool-papaparse-csv-parser/issues) — feedback is read, but responses and fixes are at the maintainer's discretion.

## License

This project is licensed under the MIT License, permitting free use, modification, and distribution.

[MIT](./LICENSE) © 2026 Jonathan Terrell

<!-- CONTRIBUTING_LICENSE_END -->
