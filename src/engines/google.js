/**
 * Google search result adapter.
 *
 * Organic results are identified by title anchors that wrap a heading and live
 * outside ad containers. Stable landmarks are tried first; the document is
 * scanned as a final fallback when Google changes its wrapper structure.
 */
(function initializeGoogleModule(root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../dom.js'), require('../url.js'));
    return;
  }

  root.yell = root.yell || {};
  root.yell.engines = root.yell.engines || {};
  root.yell.engines.google = factory(root.yell.dom, root.yell.url);
  /**
   * Builds the Google adapter.
   *
   * @param {object} dom Shared DOM helpers.
   * @param {object} url Shared URL helpers.
   * @returns {object}
   */
})(typeof globalThis !== 'undefined' ? globalThis : this, function createGoogleModule(dom, url) {
  'use strict';

  const ENGINE_ID = 'google';
  const ENGINE_LABEL = 'Google';
  const AD_CONTAINER_SELECTOR =
    '#tads, #tvcap, #bottomads, [data-text-ad], [data-ta-slot], [data-ad]';
  const AD_HOST_DOMAINS = Object.freeze([
    'googleadservices.com',
    'googlesyndication.com',
    'doubleclick.net',
  ]);
  const NON_WEB_TBM_VALUES = new Set(['isch', 'vid', 'shop', 'bks', 'fin', 'lcl', 'pts', 'plc']);
  const RESULT_SCOPE_SELECTORS = Object.freeze(['#rso', '#search', '[role="main"]']);
  const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6, [role="heading"]';

  /**
   * Checks whether a hostname belongs to a Google search domain.
   *
   * @param {string} hostname Hostname to test.
   * @returns {boolean}
   */
  function isGoogleSearchHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (host === 'google.com' || host === 'www.google.com') {
      return true;
    }
    return /^(?:www\.)?google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host);
  }

  /**
   * Checks whether a hostname serves Google ads.
   *
   * @param {string} hostname Hostname to test.
   * @returns {boolean}
   */
  function isAdHost(hostname) {
    return AD_HOST_DOMAINS.some((domain) => url.hostMatches(hostname, domain));
  }

  /**
   * Checks whether a link carries Google ad click tracking.
   *
   * @param {Element} anchor Anchor element.
   * @returns {boolean}
   */
  function hasAdTracking(anchor) {
    const ping = String(anchor.getAttribute('ping') || '');
    return (
      ping.includes('/aclk') ||
      ping.includes('googleadservices.com') ||
      ping.includes('googlesyndication.com')
    );
  }

  /**
   * Extracts the raw query from a Google web search URL.
   *
   * @param {URL} parsedUrl Parsed page URL.
   * @returns {string | null}
   */
  function getSearchQuery(parsedUrl) {
    if (!isGoogleSearchHost(parsedUrl.hostname) || !/^\/search\/?$/.test(parsedUrl.pathname)) {
      return null;
    }

    const query = parsedUrl.searchParams.get('q');
    if (query == null || query.trim().length === 0) {
      return null;
    }

    const vertical = parsedUrl.searchParams.get('tbm');
    if (vertical && NON_WEB_TBM_VALUES.has(vertical.toLowerCase())) {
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
    if (!parsedLink || isAdHost(parsedLink.hostname)) {
      return null;
    }

    if (isGoogleSearchHost(parsedLink.hostname)) {
      const path = parsedLink.pathname;
      if (path === '/search' || path.startsWith('/aclk') || path.startsWith('/pagead')) {
        return null;
      }

      const target = url.unwrapQueryParameter(parsedLink, ['q', 'url']);
      if (!target || isAdHost(target.hostname) || isGoogleSearchHost(target.hostname)) {
        return null;
      }

      return target.href;
    }

    return parsedLink.href;
  }

  /**
   * Checks whether an anchor follows Google's organic title-link structure.
   *
   * @param {Element} anchor Anchor element.
   * @returns {boolean}
   */
  function isTitleAnchor(anchor) {
    if (!dom.hasHeading(anchor)) {
      return false;
    }
    return dom.getAnchorText(anchor).length > 0;
  }

  /**
   * Builds a result from an accepted anchor.
   *
   * @param {Element} anchor Anchor element.
   * @param {URL} currentUrl Current search page URL.
   * @returns {object | null}
   */
  function buildResult(anchor, currentUrl) {
    if (hasAdTracking(anchor)) {
      return null;
    }

    const targetUrl = resolveResultUrl(anchor.getAttribute('href'), currentUrl);
    if (!targetUrl) {
      return null;
    }

    const heading = anchor.querySelector(HEADING_SELECTOR);
    const headingText = heading ? dom.normalizeText(heading.textContent) : '';
    return {
      engineId: ENGINE_ID,
      anchor,
      url: targetUrl,
      title: headingText || dom.getAnchorText(anchor),
    };
  }

  /**
   * Finds the first organic Google result in the document.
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
});
