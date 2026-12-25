/**
 * Tests for trailing-bang query parsing.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseBangQuery, hasNavigationMarker, NAVIGATION_MARKER_HASH } = require('../src/query.js');

test('activates on a plain trailing bang', () => {
  assert.deepEqual(parseBangQuery('nike!'), {
    active: true,
    original: 'nike!',
    searchTerm: 'nike',
  });
});

test('leaves normal queries inactive', () => {
  for (const query of ['nike', 'nike shoes', 'nike! shoes', 'what?', '']) {
    assert.equal(parseBangQuery(query).active, false, query);
  }
});

test('accepts trailing whitespace and repeated trailing bangs', () => {
  assert.deepEqual(parseBangQuery('  nike!  '), {
    active: true,
    original: 'nike!',
    searchTerm: 'nike',
  });
  assert.deepEqual(parseBangQuery('nike !'), {
    active: true,
    original: 'nike !',
    searchTerm: 'nike',
  });
  assert.deepEqual(parseBangQuery('nike!!'), {
    active: true,
    original: 'nike!!',
    searchTerm: 'nike',
  });
});

test('keeps internal bangs in the search term', () => {
  assert.deepEqual(parseBangQuery('nike!shoes!'), {
    active: true,
    original: 'nike!shoes!',
    searchTerm: 'nike!shoes',
  });
});

test('ignores queries made only of bangs or whitespace', () => {
  for (const query of ['!', '!!', '  !  ', '   ']) {
    const parsed = parseBangQuery(query);
    assert.equal(parsed.active, false, query);
    assert.equal(parsed.searchTerm, '', query);
  }
});

test('exposes the cleaned search term for queries without a bang', () => {
  assert.deepEqual(parseBangQuery('nike'), {
    active: false,
    original: 'nike',
    searchTerm: 'nike',
  });
});

test('recognizes only the exact local navigation marker fragment', () => {
  assert.equal(NAVIGATION_MARKER_HASH, '#yell');
  assert.equal(hasNavigationMarker('#yell'), true);
  for (const hash of ['', '#yell=1', '#yell2', '#YELL', null, undefined, 1]) {
    assert.equal(hasNavigationMarker(hash), false, String(hash));
  }
});

test('handles non-string input without throwing', () => {
  for (const value of [null, undefined, 42, {}, []]) {
    assert.deepEqual(parseBangQuery(value), {
      active: false,
      original: '',
      searchTerm: '',
    });
  }
});
