/**
 * End-to-end extension tests that load the unpacked extension in Chromium and
 * drive real search flows with deterministic network fixtures.
 *
 * Run with: npm run test:e2e
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const NAVIGATION_TIMEOUT_MS = 5000;
const NEGATIVE_CASE_WAIT_MS = 800;
const TIMEOUT_EVENT_MS = 14000;
const observedSearchRequests = [];

const LANDING_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Nike Landing</title></head>
  <body><h1>Nike</h1></body>
</html>`;

const GOOGLE_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Google Search</title></head>
  <body>
    <header><a href="/search?q=about"><h1>Google</h1></a></header>
    <div role="main">
      <div id="search">
        <div id="tads">
          <div data-text-ad="1"><a href="https://ads.example/"><h3>Sponsored</h3></a></div>
        </div>
        <div id="rso">
          <div data-text-ad="1"><a href="https://ads.example/two"><h3>Sponsored two</h3></a></div>
          <div><a href="https://www.nike.com/"><h3>Nike. Just Do It. Nike.com</h3></a></div>
          <div><a href="https://en.wikipedia.org/wiki/Nike,_Inc."><h3>Nike - Wikipedia</h3></a></div>
        </div>
      </div>
    </div>
  </body>
</html>`;

const GOOGLE_ALL_ADS_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Google Search</title></head>
  <body>
    <div role="main">
      <div id="search">
        <div id="rso">
          <div data-text-ad="1"><a href="https://ads.example/one"><h3>Sponsored one</h3></a></div>
          <div data-text-ad="1"><a href="https://ads.example/two"><h3>Sponsored two</h3></a></div>
        </div>
      </div>
    </div>
  </body>
</html>`;

const GOOGLE_CHALLENGE_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Sorry</title></head>
  <body>
    <main>
      <h1>Our systems have detected unusual traffic from your computer network.</h1>
      <a href="https://support.google.com/websearch"><h3>Why did this happen?</h3></a>
    </main>
  </body>
</html>`;

const DUCKDUCKGO_PAGE = `<!doctype html>
<html lang="en">
  <head><title>DuckDuckGo</title></head>
  <body>
    <div data-testid="mainline">
      <ol class="react-results--main">
        <li data-layout="ad">
          <article data-testid="ad">
            <a data-testid="result-title-a" href="https://duckduckgo.com/y.js?ad_domain=ads.example">Sponsored</a>
          </article>
        </li>
        <li data-layout="organic">
          <article data-testid="result">
            <h2><a data-testid="result-title-a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.nike.com%2F&rut=abc">Nike. Just Do It. Nike.com</a></h2>
          </article>
        </li>
      </ol>
    </div>
  </body>
</html>`;

const BRAVE_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Brave Search</title></head>
  <body>
    <main>
      <div class="snippet" data-type="ad" data-placement-id="ad-1">
        <a href="/go/v1#ad-token"><div class="title">Sponsored</div></a>
      </div>
      <div class="snippet" data-pos="1" data-type="web">
        <a href="https://search.brave.com/go/v1#nike-token" target="_self">
          <div class="site-name">Nike</div>
          <div class="title search-snippet-title">Nike. Just Do It. Nike.com</div>
        </a>
      </div>
    </main>
  </body>
</html>`;

const BING_PAGE = `<!doctype html>
<html lang="en">
  <head><title>Bing</title></head>
  <body>
    <main><div><a href="https://www.nike.com/"><h3>Nike. Just Do It.</h3></a></div></main>
  </body>
</html>`;

/**
 * Returns executable candidates from the Playwright browser cache.
 *
 * @returns {string[]}
 */
function findPlaywrightCacheExecutables() {
  const cacheRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.platform === 'win32' && path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'),
    process.platform === 'darwin' && path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    process.platform !== 'win32' &&
      process.platform !== 'darwin' &&
      path.join(os.homedir(), '.cache', 'ms-playwright'),
  ].filter(Boolean);

  const relativeExecutables = {
    win32: [
      ['chrome-win64', 'chrome.exe'],
      ['chrome-win', 'chrome.exe'],
    ],
    darwin: [
      ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
      ['chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
    ],
    linux: [
      ['chrome-linux64', 'chrome'],
      ['chrome-linux', 'chrome'],
    ],
  }[process.platform] || [
    ['chrome-linux64', 'chrome'],
    ['chrome-linux', 'chrome'],
  ];

  const candidates = [];
  for (const cacheRoot of cacheRoots) {
    if (!fs.existsSync(cacheRoot)) {
      continue;
    }
    const revisionDirectories = fs
      .readdirSync(cacheRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('chromium-'))
      .map((entry) => entry.name)
      .sort()
      .reverse();
    for (const revisionDirectory of revisionDirectories) {
      for (const relativeExecutable of relativeExecutables) {
        candidates.push(path.join(cacheRoot, revisionDirectory, ...relativeExecutable));
      }
    }
  }
  return candidates;
}

/**
 * Locates a Chromium executable for the extension test.
 *
 * @returns {string}
 */
function findBrowserExecutable() {
  const candidates = [];
  if (process.env.CHROME_PATH) {
    candidates.push(process.env.CHROME_PATH);
  }
  try {
    const bundledExecutable = chromium.executablePath();
    if (bundledExecutable) {
      candidates.push(bundledExecutable);
    }
  } catch {
    console.warn('Could not resolve the Playwright Chromium path; checking other candidates.');
  }
  candidates.push(...findPlaywrightCacheExecutables());

  if (process.platform === 'win32') {
    candidates.push(
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
    );
  }

  const executablePath = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!executablePath) {
    throw new Error(
      'No Chromium executable found. Set CHROME_PATH or run: npx playwright-core install chromium',
    );
  }
  return executablePath;
}

/**
 * Serves deterministic search result pages and landing pages.
 *
 * @param {import('playwright-core').Route} route Playwright route.
 * @returns {Promise<void>}
 */
async function fulfillFixture(route) {
  const requestUrl = new URL(route.request().url());
  const host = requestUrl.hostname;
  const pathname = requestUrl.pathname;
  const isSearchRequest =
    (host === 'www.google.com' && pathname === '/search') ||
    host === 'duckduckgo.com' ||
    (host === 'search.brave.com' && pathname === '/search');
  if (isSearchRequest) {
    observedSearchRequests.push(requestUrl);
  }

  if (host === 'www.google.com' && pathname === '/search') {
    const query = requestUrl.searchParams.get('q');
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: query === 'allads' ? GOOGLE_ALL_ADS_PAGE : GOOGLE_PAGE,
    });
  }
  if (host === 'www.google.com' && pathname === '/sorry/index') {
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: GOOGLE_CHALLENGE_PAGE,
    });
  }
  if (host === 'duckduckgo.com') {
    return route.fulfill({ status: 200, contentType: 'text/html', body: DUCKDUCKGO_PAGE });
  }
  if (host === 'search.brave.com' && pathname === '/search') {
    return route.fulfill({ status: 200, contentType: 'text/html', body: BRAVE_PAGE });
  }
  if (host === 'search.brave.com' && pathname.startsWith('/go/v1')) {
    return route.fulfill({ status: 200, contentType: 'text/html', body: LANDING_PAGE });
  }
  if (host === 'www.nike.com') {
    return route.fulfill({ status: 200, contentType: 'text/html', body: LANDING_PAGE });
  }
  if (host === 'www.bing.com') {
    return route.fulfill({ status: 200, contentType: 'text/html', body: BING_PAGE });
  }
  return route.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
}

/**
 * Runs one successful search flow and verifies the landing page.
 *
 * @param {import('playwright-core').BrowserContext} context Browser context.
 * @param {{ name: string, searchUrl: string, expectedUrl: RegExp }} testCase Test case.
 * @returns {Promise<void>}
 */
async function runRedirectCase(context, testCase) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  observedSearchRequests.length = 0;

  try {
    const startedAt = Date.now();
    await page.goto(testCase.searchUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(testCase.expectedUrl, { timeout: NAVIGATION_TIMEOUT_MS });
    await page.waitForLoadState('domcontentloaded');

    assert.equal(await page.title(), 'Nike Landing');
    assert.deepEqual(pageErrors, []);
    assert.equal(observedSearchRequests.length, 1);
    const searchRequest = observedSearchRequests[0];
    assert.equal(searchRequest.searchParams.get('q'), 'nike');
    assert.equal(searchRequest.searchParams.has('yell'), false);
    assert.ok(!searchRequest.href.includes('!'));
    console.log(
      `PASS ${testCase.name}: clean search q=nike, landed on ${page.url()} (${Date.now() - startedAt} ms)`,
    );
  } finally {
    await page.close();
  }
}

/**
 * Verifies that a page is left untouched.
 *
 * @param {import('playwright-core').BrowserContext} context Browser context.
 * @param {{ name: string, url: string, waitMs?: number }} testCase Test case.
 * @returns {Promise<void>}
 */
async function runNoRedirectCase(context, testCase) {
  const page = await context.newPage();
  try {
    await page.goto(testCase.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(testCase.waitMs ?? NEGATIVE_CASE_WAIT_MS);
    assert.equal(page.url(), testCase.url);
    console.log(`PASS ${testCase.name}: stayed on ${page.url()}`);
  } finally {
    await page.close();
  }
}

/**
 * Verifies the all-ads timeout path: no redirect, warning logged, page intact.
 *
 * @param {import('playwright-core').BrowserContext} context Browser context.
 * @returns {Promise<void>}
 */
async function runTimeoutCase(context) {
  const page = await context.newPage();
  const allAdsUrl = 'https://www.google.com/search?q=allads%21&hl=en';
  const cleanAllAdsUrl = 'https://www.google.com/search?q=allads&hl=en';
  observedSearchRequests.length = 0;
  try {
    const warningPromise = page.waitForEvent('console', {
      predicate: (message) => message.text().includes('[Yell] No organic Google result found'),
      timeout: TIMEOUT_EVENT_MS,
    });
    await page.goto(allAdsUrl, { waitUntil: 'domcontentloaded' });
    const warning = await warningPromise;

    assert.match(warning.text(), /No organic Google result found for "allads"/);
    assert.equal(page.url(), cleanAllAdsUrl);
    assert.equal(observedSearchRequests.length, 1);
    assert.equal(observedSearchRequests[0].searchParams.get('q'), 'allads');
    assert.ok(!observedSearchRequests[0].href.includes('!'));
    console.log('PASS all-ads timeout: clean search q=allads, warning logged, no redirect');
  } finally {
    await page.close();
  }
}

/**
 * Runs the complete end-to-end suite.
 *
 * @returns {Promise<void>}
 */
async function main() {
  const executablePath = findBrowserExecutable();
  const extensionPath = PROJECT_ROOT.split(path.sep).join('/');
  const userDataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'yell-e2e-'));
  let browserContext;

  try {
    browserContext = await chromium.launchPersistentContext(userDataDirectory, {
      headless: true,
      executablePath,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--no-first-run',
        '--no-default-browser-check',
      ],
    });
    await browserContext.route('**/*', fulfillFixture);

    await runRedirectCase(browserContext, {
      name: 'Google bang search',
      searchUrl: 'https://www.google.com/search?q=nike%21&hl=en',
      expectedUrl: /^https:\/\/www\.nike\.com\/$/,
    });
    await runRedirectCase(browserContext, {
      name: 'DuckDuckGo bang search',
      searchUrl: 'https://duckduckgo.com/?q=nike%21&ia=web',
      expectedUrl: /^https:\/\/www\.nike\.com\/$/,
    });
    await runRedirectCase(browserContext, {
      name: 'Brave bang search with source=desktop',
      searchUrl: 'https://search.brave.com/search?q=nike%21&source=desktop',
      expectedUrl: /^https:\/\/search\.brave\.com\/go\/v1#nike-token$/,
    });

    await runNoRedirectCase(browserContext, {
      name: 'Normal query without bang',
      url: 'https://www.google.com/search?q=nike&hl=en',
    });
    await runNoRedirectCase(browserContext, {
      name: 'Unsupported search engine',
      url: 'https://www.bing.com/search?q=nike%21',
    });
    await runNoRedirectCase(browserContext, {
      name: 'Verification page',
      url: 'https://www.google.com/sorry/index?continue=https://www.google.com/search%3Fq%3Dnike%21',
    });
    await runTimeoutCase(browserContext);

    console.log(`E2E suite passed with ${executablePath}`);
  } finally {
    if (browserContext) {
      await browserContext.close();
    }
    fs.rmSync(userDataDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('E2E suite failed:', error);
  process.exitCode = 1;
});
