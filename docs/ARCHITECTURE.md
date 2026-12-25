# Architecture and design

## Overview

Yell is a Manifest V3 Chrome extension that turns a search query ending in `!` into a normal clean-query search and redirects to the first non-sponsored organic result. It supports Google, DuckDuckGo, and Brave Search. It has no build step, no runtime dependencies, no background service worker, and no network code of its own. It requests one permission, `declarativeNetRequestWithHostAccess`, with host access limited to supported search URLs, so a static rule can strip the trailing `!` before Chrome sends the search request.

The extension consists of three surfaces:

1. A static `declarativeNetRequest` ruleset that rewrites outgoing search URLs before they reach the network.
2. A content script bundle injected only into supported search result URLs.
3. A static popup that explains how the extension works.

## Requirements

- Chrome or Chromium with Manifest V3 support.
- No runtime configuration.
- Development: Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` (required by jsdom 31.3) and npm.

## Folder structure

```text
.
├── manifest.json                 MV3 manifest, permissions, URL matches, script order
├── biome.json                    Lint and format configuration
├── package.json                  Development scripts and dev dependencies
├── package-lock.json             Locked dependency graph
├── LICENSE                       MIT license
├── README.md                     User and contributor guide
├── docs/
│   ├── ARCHITECTURE.md           This document
│   ├── CHECKLIST.md              Engineering checklist audit
│   ├── PRIVACY.md                Public privacy policy
│   └── screenshots/popup.png     README screenshot
├── icons/
│   ├── icon.svg                  Source asset
│   └── icon16.png, icon32.png, icon48.png, icon128.png
├── popup/
│   ├── popup.html                Static explanation popup
│   └── popup.css                 Popup styles
├── rules/
│   └── strip-bang.json           Static pre-request rewrite rules
├── scripts/
│   └── package-extension.cjs     Chrome Web Store zip builder
├── store/
│   ├── listing.md                Store copy, permission and privacy answers
│   ├── shot1.png, shot2.png      1280x800 store screenshots
│   ├── promo-small.png           440x280 promo tile
│   ├── promo-marquee.png         1400x560 marquee tile
│   └── yell-1.0.0.zip            Chrome Web Store upload package
├── src/
│   ├── query.js                  Trailing-bang and marker parsing
│   ├── url.js                    HTTP(S) parsing and redirect unwrapping
│   ├── dom.js                    Shared DOM heuristics
│   ├── controller.js             Marker removal, waiting, delay, recheck, navigation
│   ├── content.js                Browser entry point
│   └── engines/
│       ├── google.js             Google adapter
│       ├── duckduckgo.js         DuckDuckGo adapter
│       ├── brave.js              Brave Search adapter
│       └── registry.js           URL to adapter mapping
└── tests/
    ├── helpers.js                jsdom helpers
    ├── query.test.js             Query and marker parsing
    ├── url.test.js               URL helpers and engine URL extraction
    ├── engines.test.js           Adapter behavior and layout simulations
    ├── controller.test.js        Timing, timeout, SPA, error, and safety tests
    ├── rules.test.js             Rewrite rule coverage and URL transformations
    ├── manifest.test.js          Extension metadata checks
    ├── package.test.js           Store zip contents and root manifest checks
    └── e2e/extension.e2e.cjs     Real Chromium extension flow tests
```

## Runtime flow

1. The user searches normally with Google, DuckDuckGo, or Brave Search, ending the query with `!`.
2. Before Chrome sends the search request, a static rewrite rule matches the supported search URL, removes the trailing `!` from `q`, and appends the fragment `#yell`. For example, `?q=nike!&hl=en` becomes `?q=nike&hl=en#yell`, and Chrome requests `?q=nike&hl=en` without the fragment.
3. The search engine receives a clean query and no marker. Yell has made no request of its own.
4. At `document_start`, Chrome injects the content scripts listed in `manifest.json`, in dependency order:
   `query.js`, `url.js`, `dom.js`, engine adapters, `registry.js`, `controller.js`, `content.js`.
5. Each classic script attaches its API to an isolated `globalThis.yell` namespace. In Node tests the same files expose CommonJS modules.
6. `content.js` calls `controller.start` with the live document, window, registry, and console.
7. The controller inspects the marked URL, records the active query, and removes `#yell` from the address bar with `history.replaceState` before page scripts run.
8. The controller scans the DOM immediately, on debounced mutations, and on a polling interval until an organic result appears.
9. When an organic result appears, the controller chooses a random delay between 100 and 500 ms.
10. When the delay expires, the controller rescans the current DOM, verifies the target URL, and calls `window.location.replace`.
11. The controller stops all observers and timers before navigating.

## Pre-request rewrite and local marker

The rewrite is a static declarativeNetRequest ruleset in `rules/strip-bang.json`, enabled in `manifest.json`. It has one main-frame redirect rule per supported Google search host plus one each for DuckDuckGo and Brave Search.

Each rule matches three capture groups:

1. The scheme, search host, and search path.
2. All parameters up to and including the clean `q` value, excluding any trailing bang or whitespace unit.
3. Any parameters after `q`.

The substitution is `\1\2\3#yell`. Bangs are matched as raw `!` or percent-encoded `%21`, including repeated bangs and trailing encoded spaces. The `q` prefix excludes bang units, including `%21`, so repeated encoded bangs are fully removed rather than partially consumed. Bang-only queries are not rewritten.

Why this shape:

- **Fragment-only marker.** URL fragments never travel over HTTP, so the search engine cannot see `#yell`. It avoids adding a query parameter or custom header.
- **One rule per Google host.** A single regex listing all regional Google domains compiled beyond Chrome's per-rule regex complexity limit and was ignored. Splitting by host keeps every rule small.
- **Host access limited to search URLs.** `host_permissions` mirrors the content script URL matches. Rules target only `main_frame`, so subresources are never touched.
- **Marker removal before page scripts.** The controller reads the initial marked URL, strips the hash, and keeps an in-memory marker signature. Later polls recognize the now-clean URL as the same active query.
- **Legacy fallback.** If a navigation bypasses the rewrite, a raw trailing `!` in the query still triggers the controller. Normal rewritten flows never take this path.
- **SPA changes.** A search changed in place reloads once. The reload is a main-frame request and is rewritten by the same rule before it reaches the search engine.

## Module responsibilities

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `rules/strip-bang.json` | Rewrites supported search requests before they are sent, removes trailing `!`, and appends the local `#yell` fragment. | Chrome declarativeNetRequest |
| `src/query.js` | Splits a raw query into trigger metadata, removes trailing bangs and whitespace, and recognizes the exact `#yell` marker. | None |
| `src/url.js` | Parses HTTP(S) URLs, checks host membership, unwraps redirect query parameters. Rejects unsafe schemes. | None |
| `src/dom.js` | Normalizes text, detects hidden elements, excludes page chrome and dialogs, checks headings, scans anchors in document order, resolves ordered scopes. | None |
| `src/engines/google.js` | Extracts Google queries, excludes ad containers and tracking links, unwraps redirect wrappers, finds first organic heading link. | `dom`, `url` |
| `src/engines/duckduckgo.js` | Extracts DuckDuckGo web queries, excludes ad containers, rejects `y.js` redirects, unwraps `uddg` redirects, finds first organic title link. | `dom`, `url` |
| `src/engines/brave.js` | Extracts Brave web queries, finds the first organic web card, preserves Brave `/go` redirects, provides layered fallbacks. | `dom`, `url` |
| `src/engines/registry.js` | Maps a URL to the first engine whose query extractor accepts it. | Engine adapters |
| `src/controller.js` | Owns marker detection and removal, trigger state, timing, DOM observation, random delay, rescans, timeout, error logging, safety checks, and navigation. | `query` |
| `src/content.js` | Wires the registry and controller to the browser page. Logs startup failures with a stack trace. | All runtime modules |
| `popup/popup.html`, `popup/popup.css` | Static explanation of usage and supported engines. | Icon asset only |

The engine adapters share a small interface:

```text
id: string
label: string
getSearchQuery(parsedUrl) -> string | null
findFirstOrganicResult(document, currentUrl) -> {
  engineId, anchor, url, title
} | null
```

`getSearchQuery` returns `null` for unsupported hosts, paths, verticals, or queries. Returning a string means the page is a supported web search page. Unsupported engines never enter the registry result.

## Engine heuristics

All adapters prefer stable semantics and structure over generated class names. Text labels such as "Sponsored" are never matched, so behavior is independent of language and locale.

### Google

- Host detection covers `google.com` and common regional `google.<tld>` and `google.co.<tld>` domains.
- Only `/search` paths are accepted. Known non-web `tbm` verticals are ignored.
- Result scopes are tried in order: `#rso`, then `#search`, then `[role="main"]`, then the document body.
- A title anchor must contain a heading (`h1` to `h6` or `[role="heading"]`).
- Anchors inside `#tads`, `#tvcap`, `#bottomads`, `[data-text-ad]`, `[data-ta-slot]`, or `[data-ad]` are excluded.
- Links carrying Google ad click tracking (`ping` with `/aclk`, Google Ads domains) are rejected.
- Google-hosted result links are unwrapped through `q` or `url` parameters for any non-search wrapper path. `/search`, `/aclk`, and `/pagead` paths are rejected.
- All returned targets must be HTTP(S) and must not be another Google search URL.

### DuckDuckGo

- Hosts: `duckduckgo.com`, `html.duckduckgo.com`, and `lite.duckduckgo.com` on the home, `/html`, or `/lite` paths.
- Non-web `ia` tabs are ignored, except absent or `ia=web`.
- Ad containers are excluded by `data-layout="ad"`, `data-testid="ad"`, `data-nrn="ad"`, legacy `result--ad` classes, and `#ads`.
- A result title link is recognized by `data-testid="result-title-a"`, by being inside a heading, or by containing a heading.
- DuckDuckGo-hosted links must carry `uddg`; `y.js` and `ad_domain` links are rejected, as are internal links.
- This supports the current React layout, legacy `.result` markup, the HTML endpoint, and the Lite endpoint.

### Brave Search

- Host `search.brave.com`, path `/search`. The `source` parameter is not restricted because Brave uses both `source=web` and `source=desktop` for normal web results, and organic selection is driven by semantic result card markers.
- Organic cards are found through `data-type="web"`, with `[data-pos]` as a secondary card marker.
- Ad containers are excluded by `data-type="ad"`, `data-placement-id`, `data-advertiser-id`, `data-campaign-id`, `#ads*`, and `.sponsored-label`.
- The title anchor is selected by content and structure: the first anchor with text that contains a title-like element, otherwise the first usable anchor with text.
- The first usable web card is authoritative. If its title link is unrecognized, the adapter returns no result instead of skipping to a later organic result.
- Brave `/go` outbound paths are preserved because Brave's own page code completes the redirect. Internal Brave links are rejected.
- A conservative fallback handles missing semantic markers only when at least two title-shaped links exist in the main column. This prevents verification pages with one help link from being mistaken for result pages.

### Locale independence

No adapter compares visible text against localized labels. Hidden states are detected through markup and inline styles. Heading structure, link destinations, semantic data attributes, and ad markers are language-neutral.

## URL safety

- Only `http:` and `https:` URLs can become navigation targets.
- Relative links resolve against the current search URL.
- The controller rejects targets whose origin, path, and query match the current page, including targets that differ only by fragment.
- Braces, raw HTML injection, `javascript:`, `data:`, and `mailto:` links are rejected by URL parsing.
- Navigation always uses `window.location.replace`, never `eval`, `innerHTML`, or user data.

## Controller state

Important defaults are defined as constants at the top of `src/controller.js`:

| Setting | Default | Purpose |
| --- | --- | --- |
| DOM debounce | 50 ms | Coalesces mutations while waiting for results |
| Poll interval | 250 ms | Detects URL changes without mutations and backups DOM scanning |
| Result timeout | 12000 ms | Stops scanning when no organic result appears |
| Minimum navigation delay | 100 ms | Lower bound of the randomized human-like pause |
| Maximum navigation delay | 500 ms | Upper bound of the randomized pause |

### Location evaluation

`evaluateLocation` runs at startup, on DOM activity, and on polling ticks.

- Inactive URL: clears active state and timers.
- Active URL with the same engine and raw query: updates the active URL and continues.
- New active URL after initial load: stops, then calls `window.location.reload()` once so in-place search changes use fresh results. This prevents stale results from a previous query.
- New active URL on initial load: starts scanning and the 12 second result timeout.

### Result scanning and navigation

- `scanActive` calls the active engine adapter and schedules navigation if a result exists.
- `scheduleNavigation` chooses `min + floor(random * (max - min + 1))`, giving every integer from 100 to 500 ms equal probability.
- The delay callback checks that the query is still active, rescans the DOM, and navigates to the latest first organic result.
- If the result disappeared during the delay, scanning resumes. Query changes cancel the delay.
- The timeout marks the current query exhausted after 12 seconds and logs one warning. Late results do not trigger navigation for that query.
- Adapter errors are logged once per query with the error object, then scanning stops for that query.
- If logging itself throws, logging failure is ignored so it cannot break navigation.

### Error handling constraints

Yell is a content script, not a standalone application. It cannot write a log file, show native dialogs, or open issue links without adding extension permissions, a service worker, or page-visible DOM overlays.

- All unexpected failures are caught and logged to the page console with a `[Yell]` prefix and the original error object, preserving the stack trace in DevTools.
- User-facing failure behavior is graceful degradation: the user remains on the search results page. No page-visible toast is injected because that would modify the search engine DOM and create a detectable extension fingerprint.
- No critical-user-error modal is implemented because Yell has no destructive actions, forms, or persisted state. Missing organic results are a normal non-exceptional outcome, reported as a console warning.

## SPA and history behavior

- Scanning uses a `MutationObserver` on `documentElement` plus a 250 ms polling fallback.
- `MutationObserver` is optional at runtime; if unavailable, polling alone still works.
- In-place changes to the same query plus tracking parameters do not cause reloads.
- Navigation uses `location.replace`, not `location.assign` or anchor clicks. Back therefore returns to the page before the search, and Yell cannot trap the user in a redirect loop.
- For Brave, navigation first goes to Brave's `/go` URL. Brave's code then replaces that page with the redirect endpoint and final target, preserving the same history behavior.

## Extension isolation and privacy

- `manifest.json` declares only `declarativeNetRequestWithHostAccess`. `host_permissions` mirrors the content script matches and covers only supported search URLs.
- The declarativeNetRequest ruleset runs only on `main_frame` requests to supported search paths. It removes the trailing `!` and appends the local fragment. It cannot block requests, modify headers, or act on other hosts.
- There is no background service worker, no extension origin requests, no storage access, no cookies access, no analytics, and no remote code.
- Content scripts run in Chrome's isolated world. The page cannot read Yell's globals, listeners, or console logs through page JavaScript.
- Yell does not add DOM nodes, classes, attributes, or global variables to the page.
- Yell does not dispatch synthetic mouse, pointer, keyboard, or click events.
- The extension has no `web_accessible_resources`, so pages cannot probe extension files.
- Inputs at trust boundaries are the page URL, query string, and anchor hrefs. All are validated before navigation.

## Traffic and behavioral profile

- The search engine receives the user's clean query, such as `nike`, not `nike!`. The `!` is removed in the browser before the request is sent.
- The `#yell` marker exists only in the local URL fragment. Fragments are not sent in HTTP requests or referrer headers, and the fragment is removed from the address bar at `document_start` before page scripts run.
- All search requests are caused by the user. The extension adds no search requests, autocomplete requests, or API calls.
- One navigation occurs per active query. There are no retries or refresh loops.
- The randomized pause avoids constant timing. The timer starts when an organic result is detected, with the exit occurring roughly 100 to 600 ms after result insertion depending on scan and scheduler overhead.
- Difference from a direct human click: no click or pointer events on the page, script-initiated navigation, possible absence of `Sec-Fetch-User`, replaced history entry, and no synthetic search-engine click beacon.
- No CAPTCHA or verification page is solved, bypassed, or refreshed.

## Popup UI

- Static HTML and CSS, no JavaScript, no inline styles, no inline scripts.
- Width 332 px, system font stack, clear hierarchy, consistent spacing and radii.
- Palette: ink `#12151c`, paper `#f7f4ec`, card `#fffdf7`, accent `#ffd43b`, accent ink `#2b2200`, muted `#5b6270`.
- Text contrast meets WCAG AA: muted text on paper is approximately 5.6:1, ink on paper is above 15:1, and accent ink on yellow is above 10:1.
- Icon is loaded from `icons/icon48.png`; source SVG is kept separately.
- No text fields or configuration exist, so placeholder, hover help, loading, and empty states do not apply.
- No first-run onboarding is needed because defaults require no configuration.

## Dependencies

Runtime dependencies: none.

| Development dependency | Version | Purpose |
| --- | --- | --- |
| `jsdom` | `^31.3.0` | Unit and regression tests with real DOM parsing |
| `playwright-core` | `1.58.0` | Loads the unpacked extension in Chromium for end-to-end tests |
| `@biomejs/biome` | `2.6.12` | Lint and format checks |
| `fflate` | `0.8.4` | Builds and verifies the Chrome Web Store zip |

`package-lock.json` locks the full dependency graph. `npm audit` reports zero vulnerabilities for the current tree.

## Manifest and URL coverage

- Permissions: `declarativeNetRequestWithHostAccess`.
- Host permissions: identical to the content script match list, covering only supported search URLs.
- Static ruleset: `strip_bang`, enabled, at `rules/strip-bang.json`, with one main-frame redirect rule per supported search host.
- Google: `*.google.com`, bare `google.com`, and common regional Google domains for `/search*`.
- DuckDuckGo: `duckduckgo.com/*`, `html.duckduckgo.com/*`, `lite.duckduckgo.com/*`.
- Brave: `search.brave.com/search*`.
- `run_at` is `document_start`; `all_frames` is `false`.
- Unsupported engines are not listed, are never rewritten, and are never injected.

## Testing strategy

### Unit and regression tests

`npm test` runs Node's test runner over `tests/*.test.js`:

- Query parsing edge cases: whitespace, repeated bangs, internal bangs, bang-only input, non-string input, exact marker matching.
- Rewrite rules: one rule per supported search host, clean rewrite for every Google domain accepted by content scripts, raw and percent-encoded bangs, parameter preservation, bang-only protection, and non-matching URLs.
- URL helpers, redirect wrappers, ad rejection, unsafe scheme rejection, query extraction.
- Engine adapters on synthetic current, legacy, localized, hostile, and structurally mutated layouts.
- Controller tests for marked and legacy triggers, marker removal before page scripts, inactive pages, delayed DOM insertion, randomized delay, rescan at expiry, timeout, stop, in-place query change, tracking parameter changes, missing `MutationObserver`, and adapter failures.
- Manifest, asset, and script-order checks.
- Store package tests: runtime-only file set, manifest at zip root, and archive verification with fflate.

### End-to-end tests

`npm run test:e2e` loads the unpacked extension into Chromium with Playwright Core:

- Serves deterministic fixture search pages through request interception, so tests do not send search traffic to real providers.
- Verifies the real extension rewrite rules turn `nike!` into a single clean `q=nike` request with no `!` and no marker query parameter for Google, DuckDuckGo, and Brave.
- Verifies Google, DuckDuckGo, and Brave bang searches reach the expected destination or Brave redirect URL.
- Verifies a normal query, an unsupported engine, and a verification page are left untouched.
- Verifies the all-ads timeout path performs a clean `q=allads` search, logs a warning, and does not navigate.
- Finds Chromium via `CHROME_PATH`, Playwright's cached browser, or standard Chrome/Edge paths.

### Captured-page validation

During development, captured Google, DuckDuckGo, and Brave result pages were also parsed directly to validate real DOM structure. Those snapshots are not committed because they contain session-specific data and third-party content. The committed tests encode the structural patterns found in them.

## Performance

- Scans are bounded by result scope selectors and stop at the first valid result.
- Adapters do not read layout properties such as `getBoundingClientRect` or `getComputedStyle`.
- The controller never scans on inactive pages; it only evaluates the URL.
- Active scanning is debounced and stops immediately after navigation, timeout, or fatal adapter error.
- Measured adapter scan time on captured pages in jsdom was approximately 25 to 56 ms for Google, 65 ms for DuckDuckGo, and 8 to 10 ms for Brave. jsdom parsing and traversal are slower than Chrome's native DOM, so these numbers are used for relative validation rather than absolute browser latency.
- In Chromium end-to-end runs, total search-to-landing time was typically 200 to 600 ms, including page load, DOM detection, and the randomized pause.
- A page-level CDP profile showed no page-world Yell frames, confirming content script isolation. Isolated-world work is small and bounded as described above.

## Installation, update, and removal

- Install: load the repository folder as an unpacked extension from `chrome://extensions`.
- Update: pull or replace the folder contents, then click Reload on the extension card.
- Remove: click Remove on `chrome://extensions`, then delete the folder if desired.
- No build or installation script is required for unpacked use because the repository root is the extension package.
- Chrome Web Store publishing: `npm run package` builds `store/yell-<version>.zip` with `manifest.json` at the zip root. Listing copy, permission justifications, privacy disclosures, and asset dimensions live in `store/listing.md`. The public privacy policy is `docs/PRIVACY.md`.
- Chrome writes a generated `_metadata/` folder for the indexed declarativeNetRequest ruleset when loading the unpacked extension. It is a runtime artifact and is gitignored.

## Known limitations

- An unmarked sponsored heading link with a direct advertiser URL and no ad marker or tracking parameter cannot be distinguished from organic content by Google or DuckDuckGo adapters.
- Brave returns no result if all card markers and title classes are removed, or if Brave moves outbound links to an unknown path.
- Results inside shadow DOM, iframes, or non-anchor click handlers are not supported.
- Verification pages are not bypassed.
- Search-engine click beacons are skipped for direct Google and DuckDuckGo navigation.
