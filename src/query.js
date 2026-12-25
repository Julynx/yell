/**
 * Parses search query triggers and the local navigation marker.
 *
 * The module is a classic script in Chrome and a CommonJS module in tests.
 */
(function initializeQueryModule(root, factory) {
  'use strict';

  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    return;
  }

  root.yell = root.yell || {};
  root.yell.query = api;
  /**
   * Builds the query parsing API.
   *
   * @returns {{ parseBangQuery: Function, hasNavigationMarker: Function, NAVIGATION_MARKER_HASH: string }}
   */
})(typeof globalThis !== 'undefined' ? globalThis : this, function createQueryModule() {
  'use strict';

  const TRAILING_BANGS = /!+\s*$/;
  const NAVIGATION_MARKER_HASH = '#yell';

  /**
   * Checks whether a URL fragment is Yell's local-only navigation marker.
   *
   * @param {unknown} hash URL fragment, including the leading "#".
   * @returns {boolean}
   */
  function hasNavigationMarker(hash) {
    return hash === NAVIGATION_MARKER_HASH;
  }

  /**
   * Splits a search query into trigger metadata.
   *
   * A query is active only when it ends with at least one "!" and still has a
   * non-empty search term after the trailing bangs and whitespace are removed.
   *
   * @param {unknown} rawQuery Query text as returned by the search engine.
   * @returns {{ active: boolean, original: string, searchTerm: string }}
   */
  function parseBangQuery(rawQuery) {
    if (typeof rawQuery !== 'string') {
      return { active: false, original: '', searchTerm: '' };
    }

    const original = rawQuery.trim();
    const hasTrailingBang = TRAILING_BANGS.test(original);
    const searchTerm = original.replace(TRAILING_BANGS, '').trimEnd().trim();

    return {
      active: hasTrailingBang && searchTerm.length > 0,
      original,
      searchTerm,
    };
  }

  return Object.freeze({
    parseBangQuery,
    hasNavigationMarker,
    NAVIGATION_MARKER_HASH,
  });
});
