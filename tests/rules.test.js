/**
 * Tests for the declarativeNetRequest rules that strip the trailing "!" before
 * the search request is sent and add the local-only navigation marker.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'manifest.json'), 'utf8'));
const rules = JSON.parse(
  fs.readFileSync(path.join(projectRoot, 'rules', 'strip-bang.json'), 'utf8'),
);

/**
 * Applies the redirect rules to a URL using JavaScript regular expressions.
 *
 * @param {string} url Request URL without a fragment.
 * @returns {string} Redirected URL, or the original URL when no rule matches.
 */
function rewriteUrl(url) {
  for (const rule of rules) {
    const expression = new RegExp(rule.condition.regexFilter);
    const match = url.match(expression);
    if (match) {
      return rule.action.redirect.regexSubstitution.replace(/\\([0-9])/g, (_, index) =>
        String(match[Number(index)] ?? ''),
      );
    }
  }
  return url;
}

/**
 * Lists unique Google search domains from the manifest match patterns.
 *
 * @returns {string[]}
 */
function getGoogleDomainsFromManifest() {
  const domains = new Set();
  for (const pattern of manifest.content_scripts[0].matches) {
    const match = pattern.match(/^https:\/\/(?:\*\.)?(google\.[^/]+)\/search\*$/);
    if (match) {
      domains.add(match[1]);
    }
  }
  return [...domains];
}

test('ruleset contains one main-frame redirect rule per supported search host', () => {
  const googleDomainCount = getGoogleDomainsFromManifest().length;
  assert.equal(rules.length, googleDomainCount + 2);
  assert.equal(new Set(rules.map((rule) => rule.id)).size, rules.length);

  for (const rule of rules) {
    assert.equal(rule.action.type, 'redirect');
    assert.deepEqual(rule.condition.resourceTypes, ['main_frame']);
    assert.ok(rule.condition.regexFilter.startsWith('^(https://'));
    assert.ok(rule.condition.regexFilter.endsWith('$'));
    assert.match(rule.action.redirect.regexSubstitution, /#yell$/);
    assert.ok(!rule.action.redirect.regexSubstitution.includes('?yell'));
    assert.ok(!rule.action.redirect.regexSubstitution.includes('&yell'));
  }
});

test('every Google domain accepted by content scripts is rewritten by a rule', () => {
  const domains = getGoogleDomainsFromManifest();
  assert.ok(domains.length >= 50);
  assert.ok(domains.includes('google.com'));
  assert.ok(domains.includes('google.co.uk'));

  for (const domain of domains) {
    assert.equal(
      rewriteUrl(`https://www.${domain}/search?q=nike!&hl=en`),
      `https://www.${domain}/search?q=nike&hl=en#yell`,
      domain,
    );
    assert.equal(
      rewriteUrl(`https://${domain}/search?q=nike%21&hl=es`),
      `https://${domain}/search?q=nike&hl=es#yell`,
      domain,
    );
  }
});

test('DuckDuckGo and Brave search URLs are rewritten to clean queries plus marker', () => {
  const cases = [
    ['https://duckduckgo.com/?q=nike!&ia=web', 'https://duckduckgo.com/?q=nike&ia=web#yell'],
    ['https://duckduckgo.com/html/?q=nike%21', 'https://duckduckgo.com/html/?q=nike#yell'],
    [
      'https://html.duckduckgo.com/html/?q=nike!&kl=us-en',
      'https://html.duckduckgo.com/html/?q=nike&kl=us-en#yell',
    ],
    [
      'https://lite.duckduckgo.com/lite/?q=nike!&kl=us-en',
      'https://lite.duckduckgo.com/lite/?q=nike&kl=us-en#yell',
    ],
    [
      'https://search.brave.com/search?q=nike!&source=web',
      'https://search.brave.com/search?q=nike&source=web#yell',
    ],
    [
      'https://search.brave.com/search?source=web&q=nike%21&spellcheck=0',
      'https://search.brave.com/search?source=web&q=nike&spellcheck=0#yell',
    ],
  ];

  for (const [input, expected] of cases) {
    assert.equal(rewriteUrl(input), expected, input);
  }
});

test('rewrite preserves other parameters and removes every trailing bang form', () => {
  const cases = [
    [
      'https://www.google.com/search?q=nike!&hl=en&gl=us',
      'https://www.google.com/search?q=nike&hl=en&gl=us#yell',
    ],
    [
      'https://www.google.com/search?hl=en&q=nike!&gl=us',
      'https://www.google.com/search?hl=en&q=nike&gl=us#yell',
    ],
    ['https://www.google.com/search?q=nike!!', 'https://www.google.com/search?q=nike#yell'],
    ['https://www.google.com/search?q=nike%21%21', 'https://www.google.com/search?q=nike#yell'],
    ['https://www.google.com/search?q=nike!%21', 'https://www.google.com/search?q=nike#yell'],
    [
      'https://www.google.com/search?q=nike+!&hl=en',
      'https://www.google.com/search?q=nike+&hl=en#yell',
    ],
    ['https://www.google.com/search?q=c%2B%2B!', 'https://www.google.com/search?q=c%2B%2B#yell'],
    ['https://www.google.com/search?q=c++!', 'https://www.google.com/search?q=c++#yell'],
    [
      'https://www.google.com/search?q=caf%C3%A9!&hl=fr',
      'https://www.google.com/search?q=caf%C3%A9&hl=fr#yell',
    ],
  ];

  for (const [input, expected] of cases) {
    assert.equal(rewriteUrl(input), expected, input);
  }
});

test('non-bang queries, internal bangs, and bang-only searches are left untouched', () => {
  const untouched = [
    'https://www.google.com/search?q=nike&hl=en',
    'https://www.google.com/search?q=nike!shoes&hl=en',
    'https://www.google.com/search?q=nike&hl=en#section',
    'https://www.google.co.uk/search?q=nike',
    'https://www.google.com/search?q=!',
    'https://www.google.com/search?q=!!',
    'https://www.google.com/search?q=%21',
    'https://www.google.com/search?q=%21%21',
    'https://www.google.com/search?hl=en',
    'https://www.google.com/searching?q=nike!',
    'https://www.google.com/webhp?q=nike!',
    'http://www.google.com/search?q=nike!',
    'https://www.google.com/search?query=nike!',
    'https://duckduckgo.com/?q=nike',
    'https://duckduckgo.com/?q=!',
    'https://duckduckgo.com/images?q=nike!',
    'https://html.duckduckgo.com/html/?q=nike!shoes',
    'https://search.brave.com/search?q=nike!shoes',
    'https://search.brave.com/images?q=nike!',
    'https://www.bing.com/search?q=nike!',
    'https://example.com/search?q=nike!',
  ];

  for (const input of untouched) {
    assert.equal(rewriteUrl(input), input, input);
  }
});
