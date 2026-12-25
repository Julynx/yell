/**
 * Engine adapter tests, including simulated layout changes.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const google = require('../src/engines/google.js');
const duckduckgo = require('../src/engines/duckduckgo.js');
const brave = require('../src/engines/brave.js');
const { htmlDocument, loadPage, stripAttributes } = require('./helpers.js');

const GOOGLE_URL = 'https://www.google.com/search?q=nike%21&hl=en';
const DUCKDUCKGO_URL = 'https://duckduckgo.com/?q=nike%21&ia=web';
const BRAVE_URL = 'https://search.brave.com/search?q=nike%21&source=web';

/**
 * Wraps an element in nested plain divs.
 *
 * @param {Element} element Element to wrap.
 * @param {number} depth Number of wrapper divs.
 * @returns {void}
 */
function wrapElement(element, depth) {
  let current = element;
  for (let index = 0; index < depth; index += 1) {
    const wrapper = element.ownerDocument.createElement('div');
    current.parentNode.insertBefore(wrapper, current);
    wrapper.appendChild(current);
    current = wrapper;
  }
}

/**
 * Runs an engine adapter against a parsed page.
 *
 * @param {object} engine Engine adapter.
 * @param {string} html Full HTML document.
 * @param {string} pageUrl Page URL.
 * @returns {{ result: object | null, page: object }}
 */
function findResult(engine, html, pageUrl) {
  const page = loadPage(html, pageUrl);
  const result = engine.findFirstOrganicResult(page.document, page.url);
  return { result, page };
}

/**
 * Builds a Google results page with sponsored blocks before organic results.
 *
 * @param {object} [options] Fixture options.
 * @returns {string}
 */
function googleMarkup(options = {}) {
  const firstHref = options.firstHref || 'https://www.nike.com/';
  const firstTitle = options.firstTitle || 'Nike. Just Do It.';
  const lang = options.lang || 'en';
  const ariaLabel = options.ariaLabel || 'Ads';
  return htmlDocument(
    `
    <header><a href="https://www.google.com/search?q=about"><h1>Google</h1></a></header>
    <div role="main">
      <div id="search">
        <div id="tads" role="region" aria-label="${ariaLabel}">
          <div class="MjjYud" data-text-ad="1">
            <a href="https://ads.example/shop"><h3>Sponsored Nike</h3></a>
          </div>
        </div>
        <div id="rso">
          <div class="MjjYud" data-text-ad="1">
            <a href="https://ads.example/second"><h3>Sponsored result</h3></a>
          </div>
          <div class="MjjYud">
            <div class="yuRUbf">
              <a href="${firstHref}"><h3>${firstTitle}</h3><cite>https://www.nike.com</cite></a>
            </div>
          </div>
          <div class="MjjYud">
            <a href="https://en.wikipedia.org/wiki/Nike,_Inc."><h3>Nike (company) - Wikipedia</h3></a>
          </div>
        </div>
      </div>
    </div>
    `,
    lang,
  );
}

/**
 * Builds a current DuckDuckGo results page with an ad and a shopping rail.
 *
 * @param {object} [options] Fixture options.
 * @returns {string}
 */
function duckDuckGoMarkup(options = {}) {
  const firstHref =
    options.firstHref || '//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.nike.com%2F&rut=abc';
  const firstTitle = options.firstTitle || 'Nike. Just Do It.';
  return htmlDocument(`
    <div data-testid="mainline">
      <section data-testid="products">
        <a href="https://duckduckgo.com/?q=nike&ia=shopping"><h3>Shopping</h3></a>
      </section>
      <ol class="react-results--main">
        <li data-layout="ad">
          <article data-testid="ad">
            <a data-testid="result-title-a" href="https://duckduckgo.com/y.js?ad_domain=snipes.com&u3=abc"><span>Sponsored</span></a>
          </article>
        </li>
        <li data-layout="organic">
          <article data-testid="result">
            <h2><a data-testid="result-title-a" href="${firstHref}" target="_self"><span>${firstTitle}</span></a></h2>
            <div data-result="snippet">Snippet</div>
          </article>
        </li>
        <li data-layout="organic">
          <article data-testid="result">
            <h2><a data-testid="result-title-a" href="https://en.wikipedia.org/wiki/Nike,_Inc.">Nike (company) - Wikipedia</a></h2>
          </article>
        </li>
      </ol>
    </div>
  `);
}

/**
 * Builds a Brave results page with an ad, a nested sitelink cluster, and a web
 * result whose link is cloaked behind /go/v1#.
 *
 * @param {object} [options] Fixture options.
 * @returns {string}
 */
function braveMarkup(options = {}) {
  const firstHref = options.firstHref || '/go/v1#nike-token';
  const firstTitle = options.firstTitle || 'Nike. Just Do It.';
  return htmlDocument(`
    <main class="main-column svelte-iym1n4">
      <section id="mixed-main" class="svelte-e12qt1">
        <div class="snippet svelte-jmfu5f" data-type="ad" data-placement-id="ad-1">
          <a href="/go/v1#ad-token" class="svelte-14r20fy l1">
            <div class="title search-snippet-title">Sponsored</div>
          </a>
        </div>
        <div class="snippet svelte-jmfu5f" data-pos="1" data-type="web" data-keynav="true">
          <div class="result-body">
            <div class="result-content">
              <a href="${firstHref}" target="_self" rel="noopener" class="svelte-14r20fy l1">
                <div class="site-name-wrapper">
                  <div class="desktop-small-semibold">Nike</div>
                  <cite class="snippet-url">nike.com</cite>
                </div>
                <div class="title search-snippet-title line-clamp-1">${firstTitle}</div>
              </a>
            </div>
          </div>
          <div class="result-cluster">
            <div class="snippet svelte-1ajsqxo">
              <a href="https://www.nike.com/men" class="title">Men</a>
            </div>
          </div>
        </div>
        <div class="snippet svelte-jmfu5f" data-pos="2" data-type="web">
          <div class="result-content">
            <a href="https://en.wikipedia.org/wiki/Nike,_Inc." class="svelte-14r20fy l1">
              <div class="title search-snippet-title">Nike (company) - Wikipedia</div>
            </a>
          </div>
        </div>
      </section>
    </main>
  `);
}

test('Google skips top and inline sponsored blocks and picks the first organic result', () => {
  const { result, page } = findResult(google, googleMarkup(), GOOGLE_URL);
  assert.equal(result.url, 'https://www.nike.com/');
  assert.equal(result.engineId, 'google');
  assert.equal(result.title, 'Nike. Just Do It.');
  page.window.close();
});

test('Google handles localized pages and aria labels', () => {
  const markup = googleMarkup({
    lang: 'es',
    ariaLabel: 'Anuncios',
    firstTitle: 'Nike. Hazlo.',
  });
  const { result, page } = findResult(
    google,
    markup,
    'https://www.google.es/search?q=nike%21&hl=es',
  );
  assert.equal(result.url, 'https://www.nike.com/');
  assert.equal(result.title, 'Nike. Hazlo.');
  page.window.close();
});

test('Google survives removed ids and classes by falling back to structure', () => {
  const page = loadPage(googleMarkup(), GOOGLE_URL);
  stripAttributes(page.document, ['id', 'class']);
  const result = google.findFirstOrganicResult(page.document, page.url);
  assert.equal(result.url, 'https://www.nike.com/');
  page.window.close();
});

test('Google survives extra nesting, hidden blocks, and consent dialogs', () => {
  const page = loadPage(googleMarkup(), GOOGLE_URL);
  const { document } = page;
  const rso = document.querySelector('#rso');
  const organic = [...rso.children].filter((element) => !element.hasAttribute('data-text-ad'));
  for (const element of organic) {
    wrapElement(element, 3);
  }

  const hidden = document.createElement('div');
  hidden.style.display = 'none';
  hidden.innerHTML = '<a href="https://hidden.example/"><h3>Hidden result</h3></a>';
  rso.prepend(hidden);

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.innerHTML = '<a href="https://cookies.example/"><h3>Cookie settings</h3></a>';
  rso.prepend(dialog);

  stripAttributes(document, ['id', 'class']);

  const result = google.findFirstOrganicResult(document, page.url);
  assert.equal(result.url, 'https://www.nike.com/');
  page.window.close();
});

test('Google unwraps redirect links and skips tracking ads without ad markers', () => {
  const markup = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://www.google.com/aclk?sa=L&adurl=https://ads.example/click" ping="/aclk?sa=L"><h3>Tracked ad</h3></a></div>
      <div><a href="https://www.googleadservices.com/pagead/aclk?adurl=https://ads.example/"><h3>Ad network</h3></a></div>
      <div><a href="/url?q=https%3A%2F%2Fwww.nike.com%2F&sa=U&ved=abc"><h3>Nike. Just Do It.</h3></a></div>
    </div></div>
  `);
  const { result, page } = findResult(google, markup, GOOGLE_URL);
  assert.equal(result.url, 'https://www.nike.com/');
  page.window.close();
});

test('Google returns null when every result is sponsored', () => {
  const markup = htmlDocument(`
    <div role="main"><div id="rso">
      <div data-text-ad="1"><a href="https://ads.example/"><h3>Ad one</h3></a></div>
      <div data-text-ad="1"><a href="https://ads.example/two"><h3>Ad two</h3></a></div>
    </div></div>
  `);
  const { result, page } = findResult(google, markup, GOOGLE_URL);
  assert.equal(result, null);
  page.window.close();
});

test('DuckDuckGo skips sponsored and internal links and unwraps the first organic result', () => {
  const { result, page } = findResult(duckduckgo, duckDuckGoMarkup(), DUCKDUCKGO_URL);
  assert.equal(result.url, 'https://www.nike.com/');
  assert.equal(result.engineId, 'duckduckgo');
  assert.equal(result.title, 'Nike. Just Do It.');
  page.window.close();
});

test('DuckDuckGo survives removed ids and classes, extra nesting, and hidden results', () => {
  const page = loadPage(duckDuckGoMarkup(), DUCKDUCKGO_URL);
  const { document } = page;
  const articles = document.querySelectorAll('article');
  for (const article of articles) {
    wrapElement(article, 3);
  }

  const firstOrganic = [...document.querySelectorAll('li')].find(
    (item) => item.getAttribute('data-layout') === 'organic',
  );
  firstOrganic.setAttribute('aria-hidden', 'true');

  stripAttributes(document, ['id', 'class']);

  const result = duckduckgo.findFirstOrganicResult(document, page.url);
  assert.equal(result.url, 'https://en.wikipedia.org/wiki/Nike,_Inc.');
  page.window.close();
});

test('DuckDuckGo survives a consent dialog before organic results', () => {
  const page = loadPage(duckDuckGoMarkup(), DUCKDUCKGO_URL);
  const dialog = page.document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.innerHTML = '<a href="https://cookies.example/"><h3>Cookie notice</h3></a>';
  page.document.querySelector('[data-testid="mainline"]').prepend(dialog);
  stripAttributes(page.document, ['id', 'class', 'data-testid', 'data-layout']);

  const result = duckduckgo.findFirstOrganicResult(page.document, page.url);
  assert.equal(result.url, 'https://www.nike.com/');
  page.window.close();
});

test('DuckDuckGo supports legacy .result markup and rejects y.js ads', () => {
  const legacyMarkup = htmlDocument(`
    <div id="links">
      <div class="result result--ad">
        <h2><a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=ads.example">Ad title</a></h2>
      </div>
      <div class="result">
        <h2 class="result__title">
          <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.nike.com%2F&rut=abc">Nike. Just Do It.</a>
        </h2>
      </div>
    </div>
  `);
  const first = findResult(duckduckgo, legacyMarkup, DUCKDUCKGO_URL);
  assert.equal(first.result.url, 'https://www.nike.com/');
  first.page.window.close();

  const page = loadPage(legacyMarkup, DUCKDUCKGO_URL);
  stripAttributes(page.document, ['id', 'class']);
  const second = duckduckgo.findFirstOrganicResult(page.document, page.url);
  assert.equal(second.url, 'https://www.nike.com/');
  page.window.close();
});

test('DuckDuckGo rejects an ad whose y.js link is not wrapped in ad markers', () => {
  const markup = htmlDocument(`
    <div data-testid="mainline"><ol>
      <li><article>
        <h2><a data-testid="result-title-a" href="https://duckduckgo.com/y.js?ad_domain=ads.example">Sponsored</a></h2>
      </article></li>
      <li><article>
        <h2><a data-testid="result-title-a" href="https://www.nike.com/">Nike. Just Do It.</a></h2>
      </article></li>
    </ol></div>
  `);
  const { result, page } = findResult(duckduckgo, markup, DUCKDUCKGO_URL);
  assert.equal(result.url, 'https://www.nike.com/');
  page.window.close();
});

test('Brave picks the first organic web card and preserves the cloaked redirect URL', () => {
  const { result, page } = findResult(brave, braveMarkup(), BRAVE_URL);
  assert.equal(result.url, 'https://search.brave.com/go/v1#nike-token');
  assert.equal(result.engineId, 'brave');
  assert.equal(result.title, 'Nike. Just Do It.');
  page.window.close();
});

test('Brave survives removed ids, classes, and data-type attributes', () => {
  const page = loadPage(braveMarkup(), BRAVE_URL);
  stripAttributes(page.document, ['id', 'class', 'data-type']);
  const result = brave.findFirstOrganicResult(page.document, page.url);
  assert.equal(result.url, 'https://search.brave.com/go/v1#nike-token');
  page.window.close();
});

test('Brave survives extra nesting, hidden cards, and consent dialogs', () => {
  const page = loadPage(braveMarkup(), BRAVE_URL);
  const { document } = page;
  const main = document.querySelector('main');
  const webCards = [...document.querySelectorAll('[data-type="web"]')];
  wrapElement(webCards[0], 3);

  const hidden = document.createElement('div');
  hidden.setAttribute('data-type', 'web');
  hidden.hidden = true;
  hidden.innerHTML = '<a href="/go/v1#hidden-token"><div class="title">Hidden result</div></a>';
  main.prepend(hidden);

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.innerHTML =
    '<a href="https://cookies.example/"><div class="title">Cookie settings</div></a>';
  main.prepend(dialog);

  stripAttributes(document, ['id', 'class']);

  const result = brave.findFirstOrganicResult(document, page.url);
  assert.equal(result.url, 'https://search.brave.com/go/v1#nike-token');
  page.window.close();
});

test('Brave supports direct external links', () => {
  const { result, page } = findResult(
    brave,
    braveMarkup({ firstHref: 'https://www.nike.com/' }),
    BRAVE_URL,
  );
  assert.equal(result.url, 'https://www.nike.com/');
  page.window.close();
});

test('Brave prefers the title-shaped link when site name and title use separate anchors', () => {
  const markup = htmlDocument(`
    <main>
      <div class="snippet" data-type="web">
        <a href="/go/v1#site-token" class="site-link"><span>Nike</span></a>
        <a href="/go/v1#title-token" class="title-link"><h3>Nike. Just Do It.</h3></a>
      </div>
    </main>
  `);
  const { result, page } = findResult(brave, markup, BRAVE_URL);
  assert.equal(result.url, 'https://search.brave.com/go/v1#title-token');
  assert.equal(result.title, 'Nike. Just Do It.');
  page.window.close();
});

test('Brave uses accessible link text when an anchor has no visible text', () => {
  const markup = htmlDocument(`
    <main>
      <div class="snippet" data-type="web">
        <a href="/go/v1#aria-token" aria-label="Nike official site"></a>
      </div>
    </main>
  `);
  const { result, page } = findResult(brave, markup, BRAVE_URL);
  assert.equal(result.url, 'https://search.brave.com/go/v1#aria-token');
  assert.equal(result.title, 'Nike official site');
  page.window.close();
});

test('Brave does not skip to a later result when the first title link is unrecognized', () => {
  const markup = htmlDocument(`
    <main>
      <div class="snippet" data-type="web" data-pos="1">
        <a href="/unknown-outbound#token"><div class="title">Nike. Just Do It.</div></a>
      </div>
      <div class="snippet" data-type="web" data-pos="2">
        <a href="https://en.wikipedia.org/wiki/Nike,_Inc."><div class="title">Nike (company) - Wikipedia</div></a>
      </div>
    </main>
  `);
  const { result, page } = findResult(brave, markup, BRAVE_URL);
  assert.equal(result, null);
  page.window.close();
});

test('Brave falls back to heading title links when card markers are gone', () => {
  const markup = htmlDocument(`
    <main>
      <div><a href="/go/v1#first-token"><h3>Nike. Just Do It.</h3></a></div>
      <div><a href="/go/v1#second-token"><h3>Nike (company) - Wikipedia</h3></a></div>
    </main>
  `);
  const { result, page } = findResult(brave, markup, BRAVE_URL);
  assert.equal(result.url, 'https://search.brave.com/go/v1#first-token');
  page.window.close();
});

test('Brave treats a single title-like help link on a verification page as no result', () => {
  const markup = htmlDocument(`
    <main>
      <h1>Verifying you're not a bot</h1>
      <p>Quick check before you continue searching.</p>
      <a class="title" href="https://brave.com/why-am-i-seeing-this">Why am I seeing this?</a>
      <button type="button">Verify</button>
    </main>
  `);
  const { result, page } = findResult(brave, markup, BRAVE_URL);
  assert.equal(result, null);
  page.window.close();
});

test('Brave returns null when only sponsored cards exist', () => {
  const markup = htmlDocument(`
    <main>
      <div class="snippet" data-type="ad" data-placement-id="ad-1">
        <a href="/go/v1#ad-token"><div class="title">Sponsored</div></a>
      </div>
    </main>
  `);
  const { result, page } = findResult(brave, markup, BRAVE_URL);
  assert.equal(result, null);
  page.window.close();
});
