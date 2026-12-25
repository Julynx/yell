/**
 * Controller tests covering trigger detection, waiting for dynamic results,
 * timeouts, safety checks, and in-place search changes.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../src/engines/registry.js');
const controller = require('../src/controller.js');
const { htmlDocument, loadPage, createTestLogger, delay } = require('./helpers.js');

const GOOGLE_ACTIVE_URL = 'https://www.google.com/search?q=nike&hl=en#yell';

/**
 * Creates a result page and a controller wired to test doubles.
 *
 * @param {object} options Page and controller options.
 * @returns {object}
 */
function createHarness(options = {}) {
  const page = loadPage(
    options.html || htmlDocument('<div role="main"></div>'),
    options.url || GOOGLE_ACTIVE_URL,
  );
  const logger = createTestLogger();
  const replacements = [];
  const reloads = [];

  const watch = controller.start({
    document: page.document,
    window: page.window,
    registry: options.registry || registry,
    logger,
    debounceMs: options.debounceMs ?? 5,
    pollIntervalMs: options.pollIntervalMs ?? 5,
    resultTimeoutMs: options.resultTimeoutMs ?? 200,
    minNavigationDelayMs: options.minNavigationDelayMs ?? 0,
    maxNavigationDelayMs: options.maxNavigationDelayMs ?? 0,
    random: options.random,
    MutationObserver: options.MutationObserver,
    replaceLocation: (url) => replacements.push(url),
    reloadPage: () => reloads.push(page.window.location.href),
  });

  return { page, logger, replacements, reloads, watch };
}

/**
 * Inserts an organic result block into a Google-like page.
 *
 * @param {Document} document Page document.
 * @param {string} href Organic target.
 * @param {string} [title] Result title.
 * @returns {void}
 */
function appendOrganicResult(document, href, title = 'Nike. Just Do It.') {
  const scope = document.querySelector('#rso') || document.body;
  const result = document.createElement('div');
  result.innerHTML = `<a href="${href}"><h3>${title}</h3></a>`;
  scope.appendChild(result);
}

test('inspectLocation classifies marked, legacy, inactive, and unsupported pages', () => {
  const active = controller.inspectLocation(GOOGLE_ACTIVE_URL, registry);
  assert.equal(active.active, true);
  assert.equal(active.engineId, 'google');
  assert.equal(active.rawQuery, 'nike');
  assert.equal(active.searchTerm, 'nike');
  assert.equal(active.markerPresent, true);
  assert.equal(active.legacyBang, false);
  assert.equal(active.url, 'https://www.google.com/search?q=nike&hl=en');

  const legacy = controller.inspectLocation(
    'https://www.google.com/search?q=nike%21&hl=en',
    registry,
  );
  assert.equal(legacy.active, true);
  assert.equal(legacy.rawQuery, 'nike!');
  assert.equal(legacy.searchTerm, 'nike');
  assert.equal(legacy.markerPresent, false);
  assert.equal(legacy.legacyBang, true);

  const inactive = controller.inspectLocation('https://www.google.com/search?q=nike', registry);
  assert.equal(inactive.active, false);
  assert.equal(inactive.reason, 'inactive');

  const emptyMarked = controller.inspectLocation(
    'https://www.google.com/search?q=&hl=en#yell',
    registry,
  );
  assert.equal(emptyMarked.active, false);

  const unsupported = controller.inspectLocation(
    'https://www.bing.com/search?q=nike#yell',
    registry,
  );
  assert.equal(unsupported.active, false);
  assert.equal(unsupported.reason, 'unsupported');

  const images = controller.inspectLocation(
    'https://www.google.com/search?q=nike&tbm=isch#yell',
    registry,
  );
  assert.equal(images.active, false);
});

test('isSafeNavigationTarget blocks non-HTTP and same-document targets', () => {
  const current = GOOGLE_ACTIVE_URL;
  assert.equal(controller.isSafeNavigationTarget('https://www.nike.com/', current), true);
  assert.equal(
    controller.isSafeNavigationTarget('https://search.brave.com/go/v1#token', current),
    true,
  );
  assert.equal(controller.isSafeNavigationTarget(current, current), false);
  assert.equal(controller.isSafeNavigationTarget(`${current}#section`, current), false);
  assert.equal(controller.isSafeNavigationTarget('javascript:alert(1)', current), false);
  assert.equal(controller.isSafeNavigationTarget('not a url', current), false);
});

test('chooseNavigationDelay spreads delays across 100 to 500 ms by default', () => {
  assert.equal(
    controller.chooseNavigationDelay(() => 0),
    100,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => 0.5),
    300,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => 0.999999),
    500,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => 1),
    500,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => -1),
    100,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => Number.NaN),
    100,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => 0.999999, 20, 25),
    25,
  );
  assert.equal(
    controller.chooseNavigationDelay(() => 0.5, 25, 25),
    25,
  );

  const samples = Array.from({ length: 200 }, () =>
    controller.chooseNavigationDelay(() => Math.random()),
  );
  for (const sample of samples) {
    assert.ok(sample >= 100 && sample <= 500, String(sample));
  }
  assert.ok(new Set(samples).size > 20);
});

test('waits for the randomized delay before redirecting', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://www.nike.com/"><h3>Nike. Just Do It.</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({
    html,
    minNavigationDelayMs: 60,
    maxNavigationDelayMs: 80,
    random: () => 0.5,
  });
  try {
    await delay(20);
    assert.equal(harness.replacements.length, 0);
    await delay(80);
    assert.deepEqual(harness.replacements, ['https://www.nike.com/']);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('rechecks the first organic result when the delay expires', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://old.example/"><h3>Old result</h3></a></div>
      <div><a href="https://www.nike.com/"><h3>Nike. Just Do It.</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({
    html,
    minNavigationDelayMs: 60,
    maxNavigationDelayMs: 80,
    random: () => 0.5,
  });
  try {
    await delay(15);
    const firstLink = harness.page.document.querySelector('#rso a');
    firstLink.setAttribute('href', 'https://fresh.example/');
    await delay(85);
    assert.deepEqual(harness.replacements, ['https://fresh.example/']);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('query changes cancel a pending delayed redirect', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://www.nike.com/"><h3>Nike. Just Do It.</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({
    html,
    minNavigationDelayMs: 60,
    maxNavigationDelayMs: 80,
    random: () => 0.5,
  });
  try {
    await delay(15);
    harness.page.window.history.replaceState({}, '', '/search?q=other&hl=en#yell');
    appendOrganicResult(harness.page.document, 'https://other.example/', 'Other');
    await delay(85);

    assert.equal(harness.replacements.length, 0);
    assert.equal(harness.reloads.length, 1);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('removes the navigation marker from the address bar before page scripts run', () => {
  const harness = createHarness({
    html: htmlDocument('<div role="main"><div id="rso"></div></div>'),
    resultTimeoutMs: 50,
  });
  try {
    assert.equal(harness.page.window.location.hash, '');
    assert.equal(harness.page.window.location.href, 'https://www.google.com/search?q=nike&hl=en');
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('still supports a legacy trailing bang when no marker was added', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://www.nike.com/"><h3>Nike. Just Do It.</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({
    html,
    url: 'https://www.google.com/search?q=nike%21&hl=en',
  });
  try {
    await delay(35);
    assert.deepEqual(harness.replacements, ['https://www.nike.com/']);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('redirects once when an organic result is rendered after the script starts', async () => {
  const harness = createHarness();
  try {
    assert.equal(harness.page.window.location.hash, '');
    appendOrganicResult(harness.page.document, 'https://www.nike.com/');
    await delay(40);

    assert.deepEqual(harness.replacements, ['https://www.nike.com/']);
    assert.equal(harness.reloads.length, 0);
    assert.equal(harness.logger.errors.length, 0);
    assert.equal(harness.logger.warns.length, 0);
    const infoMessages = harness.logger.infos.map((entry) => String(entry[0]));
    assert.ok(infoMessages.some((message) => message.includes('Waiting 0 ms before opening.')));
    assert.ok(
      infoMessages.some((message) => message.includes('Opening the first organic google result')),
    );
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('navigates using an anchor that is already present on the page', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://www.nike.com/"><h3>Nike. Just Do It.</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({ html });
  try {
    await delay(30);
    assert.deepEqual(harness.replacements, ['https://www.nike.com/']);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('does not navigate for normal queries or unsupported search engines', async () => {
  const normalHtml = htmlDocument(
    '<div role="main"><div id="rso"><div><a href="https://www.nike.com/"><h3>Nike</h3></a></div></div></div>',
  );
  const normal = createHarness({
    html: normalHtml,
    url: 'https://www.google.com/search?q=nike',
    resultTimeoutMs: 20,
  });
  try {
    await delay(40);
    assert.equal(normal.replacements.length, 0);
    assert.equal(normal.logger.warns.length, 0);
  } finally {
    normal.watch.stop();
    normal.page.window.close();
  }

  const unsupported = createHarness({
    html: normalHtml,
    url: 'https://www.bing.com/search?q=nike%21',
    resultTimeoutMs: 20,
  });
  try {
    await delay(40);
    assert.equal(unsupported.replacements.length, 0);
    assert.equal(unsupported.logger.warns.length, 0);
  } finally {
    unsupported.watch.stop();
    unsupported.page.window.close();
  }
});

test('warns once on timeout and ignores results that arrive too late', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div data-text-ad="1"><a href="https://ads.example/"><h3>Ad</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({ html, resultTimeoutMs: 25 });
  try {
    await delay(55);
    assert.equal(harness.replacements.length, 0);
    assert.equal(harness.logger.warns.length, 1);
    assert.match(String(harness.logger.warns[0][0]), /No organic Google result found/);

    appendOrganicResult(harness.page.document, 'https://www.nike.com/');
    await delay(35);

    assert.equal(harness.replacements.length, 0);
    assert.equal(harness.logger.warns.length, 1);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('stop prevents a pending redirect', async () => {
  const harness = createHarness();
  try {
    harness.watch.stop();
    appendOrganicResult(harness.page.document, 'https://www.nike.com/');
    await delay(35);
    assert.equal(harness.replacements.length, 0);
  } finally {
    harness.page.window.close();
  }
});

test('reloads instead of using stale results when the query changes in place', async () => {
  const html = htmlDocument(`
    <div role="main"><div id="rso">
      <div><a href="https://www.adidas.com/"><h3>Adidas</h3></a></div>
    </div></div>
  `);
  const harness = createHarness({
    html,
    url: 'https://www.google.com/search?q=adidas&hl=en',
  });
  try {
    harness.page.window.history.replaceState({}, '', '/search?q=nike&hl=en#yell');
    appendOrganicResult(harness.page.document, 'https://www.nike.com/');
    await delay(45);

    assert.equal(harness.replacements.length, 0);
    assert.equal(harness.reloads.length, 1);
    assert.match(String(harness.logger.infos[0][0]), /Reloading to read fresh results/);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('tracking-parameter changes on the same active query do not reload', async () => {
  const harness = createHarness({ resultTimeoutMs: 150 });
  try {
    harness.page.window.history.replaceState({}, '', '/search?q=nike&hl=en&sca_esv=tracking-token');
    appendOrganicResult(harness.page.document, 'https://www.nike.com/');
    await delay(45);

    assert.equal(harness.reloads.length, 0);
    assert.deepEqual(harness.replacements, ['https://www.nike.com/']);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('polls for results when MutationObserver is unavailable', async () => {
  const harness = createHarness({ MutationObserver: null });
  try {
    appendOrganicResult(harness.page.document, 'https://www.nike.com/');
    await delay(45);
    assert.deepEqual(harness.replacements, ['https://www.nike.com/']);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});

test('logs engine failures loudly without throwing or spamming', async () => {
  const failure = new Error('simulated adapter failure');
  const failingEngine = {
    id: 'google',
    label: 'Google',
    findFirstOrganicResult() {
      throw failure;
    },
  };
  const fakeRegistry = {
    engineForUrl() {
      return {
        engine: failingEngine,
        rawQuery: 'nike',
        parsedUrl: new URL(GOOGLE_ACTIVE_URL),
      };
    },
  };
  const harness = createHarness({ registry: fakeRegistry, resultTimeoutMs: 50 });
  try {
    await delay(35);
    assert.equal(harness.replacements.length, 0);
    assert.equal(harness.logger.errors.length, 1);
    assert.equal(harness.logger.errors[0][1], failure);
    assert.match(String(harness.logger.errors[0][0]), /Could not inspect Google results/);
  } finally {
    harness.watch.stop();
    harness.page.window.close();
  }
});
