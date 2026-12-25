/**
 * DuckDuckGo search result adapter.
 *
 * Supports the React results page, the HTML/Lite endpoints, and legacy result
 * markup. Organic title links are selected through semantic attributes and
 * heading structure; sponsored containers and ad redirects are rejected.
 */
(function initializeDuckDuckGoModule(root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../dom.js'), require('../url.js'));
    return;
  }

  root.yell = root.yell || {};
  root.yell.engines = root.yell.engines || {};
  root.yell.engines.duckduckgo = factory(root.yell.dom, root.yell.url);
  /**
   * Builds the DuckDuckGo adapter.
   *
   * @param {object} dom Shared DOM helpers.
   * @param {object} url Shared URL helpers.
   * @returns {object}
   */
})(
  typeof globalThis !== 'undefined' ? globalThis : this,
  function createDuckDuckGoModule(dom, url) {
    'use strict';

    const ENGINE_ID = 'duckduckgo';
    const ENGINE_LABEL = 'DuckDuckGo';
    const AD_CONTAINER_SELECTOR = [
      '[data-layout="ad"]',
      'article[data-testid="ad"]',
      '[data-testid="ad"]',
      '[data-nrn="ad"]',
      '.result--ad',
      '.result--sponsored',
      '#ads',
    ].join(', ');
    const RESULT_SCOPE_SELECTORS = Object.freeze([
      '[data-testid="mainline"]',
      '#links',
      '#web_content_wrapper',
      '[role="main"]',
    ]);
    const TITLE_SELECTOR = '[data-testid="result-title-a"]';
    const HEADING_SELECTOR = 'h1, h2, h3, h4, [role="heading"]';

    /**
     * Checks whether a hostname belongs to DuckDuckGo.
     *
     * @param {string} hostname Hostname to test.
     * @returns {boolean}
     */
    function isDuckDuckGoHost(hostname) {
      return url.hostMatches(hostname, 'duckduckgo.com');
    }

    /**
     * Extracts the raw query from a DuckDuckGo web search URL.
     *
     * @param {URL} parsedUrl Parsed page URL.
     * @returns {string | null}
     */
    function getSearchQuery(parsedUrl) {
      if (!isDuckDuckGoHost(parsedUrl.hostname)) {
        return null;
      }

      const isSearchPath = /^\/(?:(?:html|lite)\/?)?$/.test(parsedUrl.pathname);
      if (!isSearchPath) {
        return null;
      }

      const activeTab = parsedUrl.searchParams.get('ia');
      if (activeTab && activeTab.toLowerCase() !== 'web') {
        return null;
      }

      const query = parsedUrl.searchParams.get('q');
      if (query == null || query.trim().length === 0) {
        return null;
      }

      return query;
    }

    /**
     * Resolves a result anchor to an external HTTP(S) URL.
     *
     * @param {string | null} href Raw anchor href.
     * @param {URL} currentUrl Current search page URL.
     * @returns {string | null}
     */
    function resolveResultUrl(href, currentUrl) {
      const parsedLink = url.parseHttpUrl(href, currentUrl);
      if (!parsedLink) {
        return null;
      }

      if (!isDuckDuckGoHost(parsedLink.hostname)) {
        return parsedLink.href;
      }

      if (parsedLink.pathname === '/y.js' || parsedLink.searchParams.has('ad_domain')) {
        return null;
      }

      if (parsedLink.searchParams.has('uddg')) {
        const target = url.unwrapQueryParameter(parsedLink, ['uddg']);
        if (!target || isDuckDuckGoHost(target.hostname)) {
          return null;
        }
        return target.href;
      }

      return null;
    }

    /**
     * Checks whether an anchor follows DuckDuckGo's result-title structure.
     *
     * @param {Element} anchor Anchor element.
     * @returns {boolean}
     */
    function isTitleAnchor(anchor) {
      if (dom.getAnchorText(anchor).length === 0) {
        return false;
      }

      if (anchor.matches(TITLE_SELECTOR)) {
        return true;
      }

      return Boolean(
        anchor.closest('h1, h2, h3, h4, [role="heading"]') ||
          anchor.querySelector(HEADING_SELECTOR),
      );
    }

    /**
     * Builds a result from an accepted anchor.
     *
     * @param {Element} anchor Anchor element.
     * @param {URL} currentUrl Current search page URL.
     * @returns {object | null}
     */
    function buildResult(anchor, currentUrl) {
      const targetUrl = resolveResultUrl(anchor.getAttribute('href'), currentUrl);
      if (!targetUrl) {
        return null;
      }

      const heading = anchor.closest('h1, h2, h3, h4') || anchor.querySelector(HEADING_SELECTOR);
      const headingText = heading ? dom.normalizeText(heading.textContent) : '';
      return {
        engineId: ENGINE_ID,
        anchor,
        url: targetUrl,
        title: headingText || dom.getAnchorText(anchor),
      };
    }

    /**
     * Finds the first organic DuckDuckGo result in the document.
     *
     * @param {Document} document Search results document.
     * @param {URL} currentUrl Current search page URL.
     * @returns {object | null}
     */
    function findFirstOrganicResult(document, currentUrl) {
      const scopes = dom.resolveScopes(document, RESULT_SCOPE_SELECTORS);

      for (const scope of scopes) {
        const result = dom.findFirstMatchingAnchor(scope, {
          skipContainerSelector: AD_CONTAINER_SELECTOR,
          acceptAnchor: isTitleAnchor,
          buildResult: (anchor) => buildResult(anchor, currentUrl),
        });
        if (result) {
          return result;
        }
      }

      return null;
    }

    return Object.freeze({
      id: ENGINE_ID,
      label: ENGINE_LABEL,
      getSearchQuery,
      findFirstOrganicResult,
      resolveResultUrl,
    });
  },
);
