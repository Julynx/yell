# Yell Privacy Policy

Effective date: December 25, 2026

Yell is a Chrome extension that lets you add `!` to the end of a search to open the first non-sponsored result. This policy explains what Yell does with information.

## Data we collect

Yell collects no personal data. It has no accounts, analytics, telemetry, advertising, crash reporting, or developer servers. It does not sell, rent, or share data.

## How Yell works

- When you search with a trailing `!` on Google, DuckDuckGo, or Brave Search, a bundled rule in your browser removes the `!` from the search URL and adds a local-only `#yell` fragment before the request is sent. The search engine receives the cleaned query without the `!` or the fragment.
- On supported search result pages, Yell reads the page locally to find the first non-sponsored result. It removes the `#yell` marker from the address bar, waits briefly, and navigates to that result.
- Yell runs only on supported search result pages and has no background service worker. It does not make network requests to the developer or to any analytics service.

## What third parties receive

When you search or open a result, your browser sends ordinary requests to your chosen search engine and to the destination website. Those services handle data under their own privacy policies. Yell adds no analytics, tracking parameters, or intermediary servers.

## Permissions

- `declarativeNetRequestWithHostAccess` is used by a static ruleset that only rewrites main-frame search URLs on supported search hosts. It removes a trailing `!` and appends the local `#yell` fragment.
- Host access is limited to Google, DuckDuckGo, and Brave Search result pages. It lets the ruleset rewrite the search request and lets the content script read organic results on those pages.

## Data retention

Yell stores no user data, so there is nothing to retain or delete. Browser history and cookies remain under your browser's normal controls.

## Changes

If this policy changes, the updated version will be published at this address with a new effective date.

## Contact

Questions or issues can be reported at https://github.com/Julynx/yell/issues.
