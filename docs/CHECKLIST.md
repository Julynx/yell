# Polished software checklist audit

Scope: Yell Chrome extension. Status values:

- **Pass**: implemented and verified.
- **Pass with documented exception**: applicable, with a deliberate constraint or limitation recorded here and in `ARCHITECTURE.md`.
- **N/A**: not applicable to this product shape.

## Code style

| Item | Status | Evidence |
| --- | --- | --- |
| Every public function and module has a docstring | Pass | Every `src/` module has a module header and every named function has JSDoc with parameters and returns. |
| Every variable has a descriptive variable name | Pass | Reviewed sources; names describe query, anchor, result, timer, and location roles. |
| Repeated logic is extracted and reused | Pass | URL parsing and unwrapping live in `url.js`; DOM predicates in `dom.js`; engine registry in `registry.js`; duplicate result-read and error handling in `controller.js` is centralized in `readActiveResult`. |
| Code is split by purpose into descriptively named modules with logical directories | Pass | `src/engines/`, shared helpers, controller, entry point, popup, tests, docs. |
| Inline comments are avoided unless strictly necessary | Pass | No line comments or non-JSDoc block comments in `src/` or `popup/`. |
| Idiomatic language features are used instead of raw loops where suitable | Pass | Uses `querySelectorAll`, `for...of`, spread, optional chaining, `Set`, `Object.freeze`, native `URL`, and native `node:test`. |
| Does not reinvent the wheel | Pass | Native browser APIs, jsdom, Playwright Core, and Biome. No custom URL parser, DOM parser, test runner, or linter. |
| No dead code, unused dependencies, unused config keys, or stale flags | Pass | Biome checks unused variables and imports; `npm ls --depth=0` shows only four used dev dependencies; no unused manifest keys. |
| Passes formatting and linting | Pass | `npm run check` passes with Biome 2.6.12 for 25 files. |

## Config, data, and metadata

| Item | Status | Evidence |
| --- | --- | --- |
| Config and data are split and loaded at runtime instead of inlined | Pass | Manifest, declarativeNetRequest rules file, popup HTML, popup CSS, and icon assets are separate files. Engine heuristics are code-level logic, not user configuration. No inline scripts or styles exist in HTML. |
| No placeholder values in metadata | Pass | `manifest.json` and `package.json` contain final name, version, description, license, and scripts. Copyright holder is the generic contributor attribution "Yell contributors". |
| Data loss protection for user data | N/A | Yell stores no user data, has no storage permission, and has no import, export, or backup surface. |

## Testing

| Item | Status | Evidence |
| --- | --- | --- |
| Regression tests exist for every major functionality | Pass | 67 tests cover query and marker parsing, rewrite rules for every supported search host, URL resolution, redirect unwrapping, ad exclusion, all three adapters, simulated layout changes, controller timing, randomized delay, rescans, timeouts, SPA query changes, errors, manifest checks, and store package contents. |
| Regression tests are up to date and pass | Pass | `npm test`: 67 passed, 0 failed. |
| End-to-end tests cover common flows in a practical environment | Pass with documented exception | `npm run test:e2e` loads the unpacked extension in real Chromium through Playwright Core and tests Google, DuckDuckGo, Brave, normal query, unsupported engine, verification page, and all-ads timeout. It also verifies the real rewrite rules send a single clean `q=nike` search request with no `!` and no marker parameter. Search pages use deterministic request fixtures to avoid sending test traffic to live search providers; this is intentional and documented. |
| End-to-end tests cover success and error cases | Pass | Success: three engines redirect. Error and negative cases: no-organic timeout logs a warning and does not redirect; verification page, unsupported engine, and plain query stay put. |
| End-to-end tests are up to date and pass | Pass | `npm run test:e2e`: 7 cases passed in Chromium 145. |

## Error handling

| Item | Status | Evidence |
| --- | --- | --- |
| Errors are logged with full traceability | Pass with documented exception | Adapter, URL, navigation, marker removal, and startup failures are caught, logged to the console with `[Yell]` prefix and the original error object, and never become unhandled rejections. A log file is not written because content scripts have no filesystem access, and adding a service worker or storage permission would exceed the extension's single-permission design. |
| User-facing failures show visual cues or modals | Pass with documented exception | User-facing failure behavior is graceful degradation: the browser stays on the search results page. A DOM error banner is deliberately not injected because modifying the search page would be a detectable extension trace. No critical modal applies because Yell has no destructive actions, forms, or stored data. |
| Graceful degradation | Pass | Missing results time out once and stop scanning; late results are ignored; adapter errors stop scanning for that query; logging errors cannot break navigation; unsupported engines and verification pages are untouched; SPA changes reload once; missing `MutationObserver` falls back to polling. |
| Network retries, backoff, and offline handling | N/A | Yell makes no network requests. Offline state is owned by the browser and search engine. |

## UI

| Item | Status | Evidence |
| --- | --- | --- |
| Hierarchy through font size, weight, and style | Pass | Popup has brand title, tagline, lead paragraph, highlighted example, section heading, and secondary footnote. |
| White space and generous margins | Pass | 18 px panel padding, consistent 16 px section spacing, rounded example card. |
| Consistent alignment and readability | Pass | Left-aligned hierarchy, flex rows for brand and example, pill wrapping for engine list. |
| Consistent color palette | Pass | CSS custom properties define ink, paper, card, line, muted, accent, and accent ink. |
| Consistent shadows, radii, and sizing | Pass | Shared radii of 10, 12, and 999 px with consistent 1 px borders. |
| Conventional structure and layout | Pass | Compact tool popup: identity, explanation, example, supported list, footnote. |
| Clear and concise language | Pass | Short sentences and direct instructions; no filler or marketing language. |
| Icons are imported from assets, not inlined | Pass | `icons/icon48.png` is loaded by `popup.html`; source is `icons/icon.svg`. No inline SVG or data URLs in popup HTML. |

## UX

| Item | Status | Evidence |
| --- | --- | --- |
| Sensible defaults, working without configuration | Pass | No options page, no settings, no required setup beyond installing the extension. |
| First-run onboarding only when significant configuration exists | N/A | No configuration exists. The static popup explains usage and supported engines whenever opened. |
| Text fields have placeholders and hover help | N/A | No text fields exist. |
| Important actions have visible feedback | Pass with documented exception | Successful bang searches immediately navigate to the target. Failure to find a result is reported in the console only, by design, to avoid altering the search page DOM. |
| Sufficient color contrast for WCAG AA | Pass | Measured contrast: muted text on paper 5.58:1, ink on paper 16.62:1, accent ink on yellow 11.06:1, muted text on card 6.03:1. All normal-text pairs exceed 4.5:1. |
| Empty, loading, and error states for every view | N/A | Popup is a static informational view with no async data. Runtime loading and error paths are handled by the controller state machine and console logging. |
| Responsiveness to window resizing | N/A | Chrome action popups are fixed-size windows. The popup uses a 332 px column with wrapping pills and no horizontal overflow. |
| `--help` with meaningful exit codes, `NO_COLOR`, and piping | N/A | Not a CLI. Development scripts inherit standard Node and npm exit codes. |
| Proper installation, update, and uninstallation flow | Pass | README documents Load unpacked, Reload, and Remove. The repository root is the extension package; no build step is required. Chrome Web Store distribution is not included. |

## Security and hygiene

| Item | Status | Evidence |
| --- | --- | --- |
| No secrets in tracked files or repository history | Pass | No credentials, tokens, or private URLs exist. Initial commit contained only `.gitignore` and a two-line README. |
| Inputs validated at trust boundaries | Pass | The rewrite ruleset only transforms `main_frame` URLs on supported search hosts and only appends a fragment marker. URL parsing accepts only HTTP(S), rejects unsafe schemes, resolves relative links, blocks same-document targets, rejects ad redirects, and validates every target before `location.replace`. No `eval`, dynamic code, or untrusted HTML injection is used. |
| Dependencies pinned or locked and follow semver | Pass | `package-lock.json` records the full graph. Package version is `1.0.0`; jsdom uses `^31.3.0`; Biome, Playwright Core, and fflate are pinned exactly. |
| Static vulnerability scanning passes or failures are documented | Pass | `npm audit --audit-level=high` reports 0 vulnerabilities. Biome static checks pass. There are no runtime dependencies. |

## Documentation

| Item | Status | Evidence |
| --- | --- | --- |
| Up-to-date technical architecture and design document | Pass | `docs/ARCHITECTURE.md` covers folder structure, runtime flow, rewrite rules, modules, engine heuristics, URL safety, controller state, error constraints, privacy, UI, dependencies, testing, performance, publishing, and limitations. |
| Clear, concise, up-to-date README | Pass | README covers purpose, screenshot, install/update/remove, behavior, privacy, resilience, development and packaging commands, store/privacy documentation links, layout, and license. |
| README screenshot for GUI app | Pass | `docs/screenshots/popup.png`, embedded at the top of README. |
| LICENSE | Pass | MIT license in `LICENSE`. |

## Performance

| Item | Status | Evidence |
| --- | --- | --- |
| Recent profiling and optimization record | Pass with documented exception | A page-level CDP profile of the extension flow showed 23 ms profile duration across 35 samples with no page-world Yell frames, confirming isolated-world execution. Adapter scans on captured pages in jsdom measured roughly 25 to 56 ms for Google, 65 ms for DuckDuckGo, and 8 to 10 ms for Brave. The isolated-world profile is not exposed by the page-level CDP session, so optimization relies on bounded scopes, no layout reads, debounced scans, early stop after navigation, and a 12 second hard stop. |

## Validation commands

```sh
npm run check
npm test
npm run test:e2e
npm run audit
npm run package
```
