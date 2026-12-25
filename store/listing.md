# Chrome Web Store listing

## Basic info

- **Name:** Yell
- **Summary** (129/132 chars):
  Why search the web when you can yell at it? Add ! at the end of your search and Yell takes you to the first non-sponsored result.
- **Category:** Tools (Productivity)
- **Language:** English (US)
- **Pricing:** Free
- **Homepage URL:** https://github.com/Julynx/yell
- **Support URL:** https://github.com/Julynx/yell/issues
- **Privacy policy URL:** https://github.com/Julynx/yell/blob/main/docs/PRIVACY.md

## Detailed description

Why search the web when you can yell at it? Add `!` at the end of your search and Yell takes you to the first non-sponsored result.

How to use it:

1. Search like you normally do, but end the query with `!`.
   Example: `nike!`
2. Yell runs the search, skips the sponsored results, and opens the first organic result automatically.
   Example: `nike.com`
3. Search without `!`, and your search engine works exactly as before.

Works with Google, DuckDuckGo, and Brave Search. Other search engines are ignored.

What you get:

- One keystroke between you and the first result.
- No sponsored results.
- No extra clicks, settings, or accounts.
- The `!` is removed before the search is sent, so your search engine sees a normal query for `nike`.
- Private by design: no data collected, no analytics, no ads, and no background service worker.

If no organic result is available, Yell leaves you on the results page. Search engines change their layouts from time to time. If Yell stops working after an update, please report it on GitHub.

## Privacy tab

- **Single purpose:** Lets you add `!` to a search query to open the first non-sponsored result on Google, DuckDuckGo, or Brave Search.
- **Permission justification:**
  - `declarativeNetRequestWithHostAccess`: Used by a static ruleset to remove a trailing `!` from supported search URLs and add a local-only `#yell` fragment before the request is sent. The ruleset only matches main-frame navigations on supported search hosts. It does not block requests, modify headers, or inspect traffic.
  - Host permissions: Limited to Google, DuckDuckGo, and Brave Search result URLs. The ruleset needs them to rewrite the search URL before the request is sent. Content scripts need them to read organic results on supported pages. No other sites are accessed.
- **Remote code:** None. All code is bundled.
- **Data usage disclosures:** Does this item collect or use any user data? No.
  - Yell has no accounts, analytics, telemetry, ads, storage, or developer servers. Search queries and result pages are processed locally by the browser and sent only to the user's chosen search engine and destination site as part of normal browsing.
  - The `#yell` marker is a URL fragment. Fragments are not sent in HTTP requests, and the content script removes the marker from the address bar before page scripts run.
- **Data compliance:** Certify "does not sell or transfer data", "not for mining", and "no other data use" as applicable.

## Assets

- Icon: `icons/icon16.png`, `icons/icon32.png`, `icons/icon48.png`, `icons/icon128.png` (128x128 store icon generated from `icons/icon.svg`).
- Screenshots: `store/shot1.png`, `store/shot2.png` (1280x800 each).
- Small promo tile: `store/promo-small.png` (440x280).
- Marquee promo tile: `store/promo-marquee.png` (1400x560).

## Packaging

The zip holds the last version submitted to the store. `manifest.json` must sit at the zip root.

- Publish a new version: bump `version` in `manifest.json`, run `npm run package`, commit `store/yell-<version>.zip`, then upload that zip in the Chrome Web Store dashboard.
- The package includes only runtime files: `manifest.json`, `rules/`, `src/`, `popup/`, and the PNG icons. Tests, docs, scripts, store metadata, and Chrome's generated `_metadata/` folder are excluded.
- Upload target for version 1.0.0: `store/yell-1.0.0.zip`.
