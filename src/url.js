/**
 * Safe URL parsing and redirect unwrapping helpers shared by engine adapters.
 *
 * The module is a classic script in Chrome and a CommonJS module in tests.
 */
(function initializeUrlModule(root, factory) {
  'use strict';

  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    return;
  }

  root.yell = root.yell || {};
  root.yell.url = api;
  /**
   * Builds the shared URL helper API.
   *
   * @returns {object}
   */
})(typeof globalThis !== 'undefined' ? globalThis : this, function createUrlModule() {
  'use strict';

  /**
   * Parses an HTTP(S) URL, optionally against a base URL.
   *
   * @param {unknown} value Candidate URL text.
   * @param {string | URL} [baseUrl] Base used to resolve relative links.
   * @returns {URL | null} Parsed URL, or null for invalid or non-HTTP(S) values.
   */
  function parseHttpUrl(value, baseUrl) {
    if (typeof value !== 'string') {
      return null;
    }

    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return null;
    }

    try {
      const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Checks whether a hostname is a domain or one of its subdomains.
   *
   * @param {string} hostname Lowercase hostname.
   * @param {string} domain Registrable domain to test against.
   * @returns {boolean}
   */
  function hostMatches(hostname, domain) {
    const normalizedHost = String(hostname || '').toLowerCase();
    const normalizedDomain = String(domain || '').toLowerCase();
    return normalizedHost === normalizedDomain || normalizedHost.endsWith(`.${normalizedDomain}`);
  }

  /**
   * Resolves the first usable URL-like query parameter in a link.
   *
   * @param {URL} parsedLink Parsed link that may wrap an external target.
   * @param {string[]} parameterNames Query parameter names in priority order.
   * @returns {URL | null} Unwrapped HTTP(S) URL, or null when none is usable.
   */
  function unwrapQueryParameter(parsedLink, parameterNames) {
    for (const parameterName of parameterNames) {
      const value = parsedLink.searchParams.get(parameterName);
      const candidate = parseHttpUrl(value);
      if (candidate) {
        return candidate;
      }
    }
    return null;
  }

  return Object.freeze({
    parseHttpUrl,
    hostMatches,
    unwrapQueryParameter,
  });
});
