/**
 * Engine registry that maps a page URL to one supported search engine.
 *
 * Unsupported search engines return no match and are left untouched.
 */
(function initializeRegistryModule(root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./google.js'),
      require('./duckduckgo.js'),
      require('./brave.js'),
    );
    return;
  }

  root.yell = root.yell || {};
  root.yell.engines = root.yell.engines || {};
  root.yell.engines.registry = factory(
    root.yell.engines.google,
    root.yell.engines.duckduckgo,
    root.yell.engines.brave,
  );
  /**
   * Builds the engine registry.
   *
   * @param {object} google Google adapter.
   * @param {object} duckduckgo DuckDuckGo adapter.
   * @param {object} brave Brave adapter.
   * @returns {{ engineForUrl: Function }}
   */
})(
  typeof globalThis !== 'undefined' ? globalThis : this,
  function createRegistryModule(google, duckduckgo, brave) {
    'use strict';

    const supportedEngines = Object.freeze([google, duckduckgo, brave]);

    /**
     * Finds the engine that owns a URL and returns its raw search query.
     *
     * @param {string} urlString Page URL.
     * @returns {{ engine: object, rawQuery: string, parsedUrl: URL } | null}
     */
    function engineForUrl(urlString) {
      let parsedUrl;
      try {
        parsedUrl = new URL(urlString);
      } catch {
        return null;
      }

      for (const engine of supportedEngines) {
        const rawQuery = engine.getSearchQuery(parsedUrl);
        if (rawQuery !== null) {
          return { engine, rawQuery, parsedUrl };
        }
      }

      return null;
    }

    return Object.freeze({ engineForUrl });
  },
);
