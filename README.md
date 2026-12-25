# Yell

Why search the web when you can yell at it? Add `!` at the end of your search and Yell takes you to the first non-sponsored result.

- `nike` searches normally with your search engine.
- `nike!` skips the sponsored results and opens the first organic result, `nike.com`.
- Works with Google, DuckDuckGo, and Brave Search.
- Other search engines are ignored.

![Yell popup](docs/screenshots/popup.png)

## Install, update, and remove

**Install**

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this repository folder.

**Update**

Replace or pull the folder contents, then click **Reload** on the extension card.

**Remove**

Click **Remove** on `chrome://extensions`, then delete the folder if desired.

There is no build step and no configuration. Yell requests access only to supported search pages and uses Chrome's `declarativeNetRequestWithHostAccess` permission to rewrite the outgoing search URL before the request is sent.

## Behavior

You search normally with `!` at the end. Yell runs the search without the `!`, skips the sponsored results, and takes you to the first organic result. Two stages make that work:

1. **Before the search request:** a static `declarativeNetRequest` rule rewrites a trailing `!` in the search query to a clean query and appends a local-only `#yell` URL fragment. For example, `https://www.google.com/search?q=nike!&hl=en` becomes `https://www.google.com/search?q=nike&hl=en#yell`. URL fragments are not sent over HTTP, so the search engine receives only `nike`.
2. **On the results page:** the content script detects `#yell` at `document_start`, reads the trigger, and removes the fragment from the address bar before page scripts run. It waits for organic results to render, skips sponsored cards, and picks the first organic result. It waits a random 100 to 500 ms, rescans to avoid stale results, then replaces the current page with the target URL.

- Normal queries without a trailing `!` are untouched.
- Unsupported engines are never injected and never rewritten.
- In-place search changes (for example, searching again from Google's results page) reload once to read fresh results instead of using stale results. The reload request is rewritten by the same rule.
- Because Yell uses navigation replacement, **Back** returns to the page before the search, not to the search page with `!`.
- If no organic result appears within 12 seconds, Yell logs a `[Yell]` warning in the page console and stays on the results page.
- If a navigation bypasses the rewrite, a raw trailing `!` in the query still triggers the legacy path.

## Privacy and traffic behavior

Yell's only network-facing effect is rewriting supported search URLs before Chrome sends them. It has no background service worker, makes no telemetry or API requests of its own, injects no synthetic clicks, and never solves, bypasses, or retries CAPTCHA or verification pages.

The search engine receives a clean query with no `!` and no `#yell` marker. The marker exists only in the browser's local URL fragment, is removed before page scripts can observe it, and is never included in HTTP requests. The redirect delay is randomized per search, navigation happens once per query, and Yell never reloads in a loop.

## Resilience

Simulated against captured Google, DuckDuckGo, and Brave Search result pages plus synthetic hostile layouts:

| Change | Google | DuckDuckGo | Brave |
| --- | --- | --- | --- |
| Ad blocker off, sponsored results present | Robust | Robust | Robust |
| Cookie consent dialog before results | Robust when it has dialog semantics or sits outside the result scope | Robust | Robust |
| Different language or locale | Robust | Robust | Robust |
| Extra nesting, table wrappers, moved containers | Robust | Robust | Robust |
| Renamed or removed classes | Robust | Robust | Robust |
| Renamed or removed IDs | Robust | Robust | Robust |
| Semantic attributes removed | Robust via heading and ad-link checks | Robust via headings and `y.js` rejection | Robust via `data-pos`, then heading/class fallback |
| All classes, IDs, and semantic attributes removed | Robust | Robust | Safe no-op: no redirect |
| Hidden decoy results | Robust | Robust | Robust |
| Challenge or verification page | Safe no-op | Safe no-op | Safe no-op |
| Unmarked ad using a direct URL and a heading, with no ad attributes or tracking link | Not robust: can be picked as organic | Not robust: can be picked as organic | Robust while organic cards keep `data-type="web"`; fails if every card marker is removed |
| Unknown outbound redirect path on the search host | Redirect wrapper paths with `q`/`url` are unwrapped | Redirect paths carrying `uddg` are unwrapped | Not robust: safe no-op, does not pick the wrong result |
| Results only inside shadow DOM, iframes, or non-link click handlers | Not supported | Not supported | Not supported |

## Development

```sh
npm install
npm run check
npm test
npm run test:e2e
npm run audit
npm run package
```

- `npm run check` runs Biome lint and format checks.
- `npm test` runs unit, regression, rewrite-rule, and package-builder tests with Node's test runner and jsdom.
- `npm run test:e2e` loads the unpacked extension in Chromium with Playwright Core and verifies Google, DuckDuckGo, Brave, normal-query, unsupported-engine, verification-page, and timeout flows. It also verifies the search engine receives `q=nike` with no `!` and no marker parameter.
- `npm run audit` checks the locked dependency tree for known vulnerabilities.
- `npm run package` builds the Chrome Web Store upload zip at `store/yell-<version>.zip`.

The end-to-end test uses deterministic request fixtures and does not send live search queries. It locates Chromium through `CHROME_PATH`, Playwright's browser cache, or standard Chrome/Edge install paths.

## Documentation

- [Architecture and design](docs/ARCHITECTURE.md): modules, rewrite rules, heuristics, controller state, security, performance, dependencies, testing.
- [Engineering checklist audit](docs/CHECKLIST.md): status of each polished-software checklist item.
- [Privacy policy](docs/PRIVACY.md).
- [Chrome Web Store listing](store/listing.md): copy, permission justifications, privacy disclosures, assets, and packaging.
- [Store screenshots](store/shot1.png) and [popup screenshot](docs/screenshots/popup.png).

## Project layout

- `manifest.json`: MV3 manifest, permissions, URL matches, content script order.
- `rules/strip-bang.json`: pre-request rewrite rules that remove `!` and add `#yell`.
- `scripts/package-extension.cjs`: Chrome Web Store zip builder.
- `store/`: listing copy, screenshots, promo tiles, and the upload zip.
- `src/query.js`: trailing `!` parsing and marker detection.
- `src/url.js`: safe URL parsing and redirect parameter unwrapping.
- `src/dom.js`: shared structural DOM heuristics.
- `src/engines/`: Google, DuckDuckGo, and Brave adapters plus the registry.
- `src/controller.js`: marker removal, result waiting, randomized delay, recheck, timeout, and navigation logic.
- `src/content.js`: browser entry point.
- `popup/` and `icons/`: extension popup and icons.
- `tests/`: unit, regression, rewrite-rule, and end-to-end tests.
- `docs/`: architecture, checklist audit, privacy policy, and screenshot.

## License

MIT. See [LICENSE](LICENSE).
