/**
 * Tests for URL helpers, redirect unwrapping, and engine URL extraction.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const urlHelpers = require('../src/url.js');
const google = require('../src/engines/google.js');
const duckduckgo = require('../src/engines/duckduckgo.js');
const brave = require('../src/engines/brave.js');

test('parseHttpUrl accepts HTTP(S) URLs and resolves relative links', () => {
  assert.equal(urlHelpers.parseHttpUrl('https://example.com/a').href, 'https://example.com/a');
  assert.equal(
    urlHelpers.parseHttpUrl('/url?q=nike', 'https://www.google.com/search?q=nike').href,
    'https://www.google.com/url?q=nike',
  );
  assert.equal(
    urlHelpers.parseHttpUrl('//example.com/a', 'https://duckduckgo.com/').href,
    'https://example.com/a',
  );
});

test('parseHttpUrl rejects unsafe and invalid values', () => {
  for (const value of [
    'javascript:alert(1)',
    'data:text/html,hi',
    'mailto:a@b.com',
    '#',
    '',
    '   ',
    null,
    7,
    'http://[bad',
  ]) {
    assert.equal(urlHelpers.parseHttpUrl(value), null, String(value));
  }
});

test('hostMatches accepts a domain and its subdomains only', () => {
  assert.equal(urlHelpers.hostMatches('google.com', 'google.com'), true);
  assert.equal(urlHelpers.hostMatches('www.google.com', 'google.com'), true);
  assert.equal(urlHelpers.hostMatches('notgoogle.com', 'google.com'), false);
  assert.equal(urlHelpers.hostMatches('google.com.evil.test', 'google.com'), false);
});

test('unwrapQueryParameter decodes the target URL', () => {
  const link = new URL('https://www.google.com/url?q=https%3A%2F%2Fwww.nike.com%2F&sa=U');
  assert.equal(urlHelpers.unwrapQueryParameter(link, ['q', 'url']).href, 'https://www.nike.com/');
});

test('Google resolves direct, /url, q, and url wrappers', () => {
  const current = new URL('https://www.google.com/search?q=nike%21');
  assert.equal(google.resolveResultUrl('https://www.nike.com/', current), 'https://www.nike.com/');
  assert.equal(
    google.resolveResultUrl('/url?q=https%3A%2F%2Fwww.nike.com%2F&sa=U', current),
    'https://www.nike.com/',
  );
  assert.equal(
    google.resolveResultUrl(
      'https://www.google.com/url?url=https%3A%2F%2Fexample.com%2Fa',
      current,
    ),
    'https://example.com/a',
  );
  assert.equal(
    google.resolveResultUrl('/url?q=https%3A%2F%2Fsupport.google.com%2Faccounts', current),
    'https://support.google.com/accounts',
  );
  assert.equal(
    google.resolveResultUrl('/interstitial?url=https%3A%2F%2Fexample.com%2Fnext', current),
    'https://example.com/next',
  );
});

test('Google rejects internal, ad, and unsafe links', () => {
  const current = new URL('https://www.google.com/search?q=nike%21');
  const rejected = [
    '/search?q=something-else',
    'https://www.google.com/maps/place/Nike',
    'https://www.google.com/aclk?sa=L&adurl=https://ads.example/',
    'https://www.googleadservices.com/pagead/aclk?adurl=https://ads.example/',
    '/url?q=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dnike',
    '/url?q=javascript%3Aalert(1)',
    'javascript:alert(1)',
    '#',
    '',
  ];
  for (const href of rejected) {
    assert.equal(google.resolveResultUrl(href, current), null, href);
  }
});

test('DuckDuckGo unwraps /l/?uddg= redirects', () => {
  const current = new URL('https://duckduckgo.com/?q=nike%21');
  assert.equal(
    duckduckgo.resolveResultUrl('/l/?uddg=https%3A%2F%2Fwww.nike.com%2F&rut=abc', current),
    'https://www.nike.com/',
  );
  assert.equal(
    duckduckgo.resolveResultUrl('//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2F', current),
    'https://example.com/',
  );
  assert.equal(
    duckduckgo.resolveResultUrl('/redirect?uddg=https%3A%2F%2Fexample.com%2Fnext', current),
    'https://example.com/next',
  );
  assert.equal(
    duckduckgo.resolveResultUrl('https://example.com/direct', current),
    'https://example.com/direct',
  );
});

test('DuckDuckGo rejects ad redirects and internal links', () => {
  const current = new URL('https://duckduckgo.com/?q=nike%21');
  const rejected = [
    'https://duckduckgo.com/y.js?ad_domain=snipes.com&u3=abc',
    '/y.js?ad_domain=snipes.com',
    '/l/?uddg=https%3A%2F%2Fduckduckgo.com%2Fy.js%3Fad_domain%3Dx',
    'https://duckduckgo.com/?q=nike&ia=shopping',
    '/html/?q=nike',
    'https://example.com/?ad_domain=snipes.com',
  ];
  for (const href of rejected.slice(0, 5)) {
    assert.equal(duckduckgo.resolveResultUrl(href, current), null, href);
  }
  assert.equal(
    duckduckgo.resolveResultUrl(rejected[5], current),
    'https://example.com/?ad_domain=snipes.com',
  );
});

test('Brave preserves /go redirects and direct external links', () => {
  const current = new URL('https://search.brave.com/search?q=nike%21&source=web');
  assert.equal(
    brave.resolveResultUrl('/go/v1#token-123', current),
    'https://search.brave.com/go/v1#token-123',
  );
  assert.equal(
    brave.resolveResultUrl('/go/v1/token-123', current),
    'https://search.brave.com/go/v1/token-123',
  );
  assert.equal(
    brave.resolveResultUrl('/go/v2#token-456', current),
    'https://search.brave.com/go/v2#token-456',
  );
  assert.equal(brave.resolveResultUrl('https://www.nike.com/', current), 'https://www.nike.com/');
  assert.equal(brave.resolveResultUrl('/search?q=other', current), null);
  assert.equal(brave.resolveResultUrl('https://search.brave.com/settings', current), null);
  assert.equal(brave.resolveResultUrl('#', current), null);
});

test('engine query extraction recognizes supported search pages', () => {
  assert.equal(google.getSearchQuery(new URL('https://www.google.com/search?q=nike%21')), 'nike!');
  assert.equal(
    google.getSearchQuery(new URL('https://www.google.co.uk/search?q=nike%21')),
    'nike!',
  );
  assert.equal(google.getSearchQuery(new URL('https://blog.google/search?q=x')), null);
  assert.equal(google.getSearchQuery(new URL('https://www.google.com/maps/search?q=nike')), null);
  assert.equal(
    google.getSearchQuery(new URL('https://www.google.com/search?q=nike&tbm=isch')),
    null,
  );

  assert.equal(
    duckduckgo.getSearchQuery(new URL('https://duckduckgo.com/?q=nike%21&ia=web')),
    'nike!',
  );
  assert.equal(
    duckduckgo.getSearchQuery(new URL('https://html.duckduckgo.com/html/?q=nike%21')),
    'nike!',
  );
  assert.equal(
    duckduckgo.getSearchQuery(new URL('https://lite.duckduckgo.com/lite/?q=nike%21')),
    'nike!',
  );
  assert.equal(
    duckduckgo.getSearchQuery(new URL('https://duckduckgo.com/?q=nike&ia=images')),
    null,
  );
  assert.equal(duckduckgo.getSearchQuery(new URL('https://duckduckgo.com/y.js?ad_domain=x')), null);

  assert.equal(
    brave.getSearchQuery(new URL('https://search.brave.com/search?q=nike%21&source=web')),
    'nike!',
  );
  assert.equal(
    brave.getSearchQuery(new URL('https://search.brave.com/search?q=bbva&source=desktop#yell')),
    'bbva',
  );
  assert.equal(brave.getSearchQuery(new URL('https://search.brave.com/search?q=nike%21')), 'nike!');
  assert.equal(brave.getSearchQuery(new URL('https://brave.com/search?q=nike')), null);
});
