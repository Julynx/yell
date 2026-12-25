/**
 * Brave Search result adapter.
 *
 * Brave marks result cards with a semantic data-type attribute. Organic web
 * cards carry data-type="web"; sponsored cards use data-type="ad" and usually
 * expose ad metadata attributes as well. The title anchor is chosen by content
 * and structure inside a card rather than by hashed Svelte class names.
 */
(function initializeBraveModule(root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../dom.js'), require('../url.js'));
    return;
  }

  root.yell = root.yell || {};
  root.yell.engines = root.yell.engines || {};
  root.yell.engines.brave = factory(root.yell.dom, root.yell.url);
  /**
   * Builds the Brave Search adapter.
   *
   * @param {object} dom Shared DOM helpers.
   * @param {object} url Shared URL helpers.
   * @returns {object}
   */
})(typeof globalThis !== 'undefined' ? globalThis : this, function createBraveModule(dom, url) {
  'use strict';

  const ENGINE_ID = 'brave';
  const ENGINE_LABEL = 'Brave Search';
  const CARD_SELECTORS = Object.freeze(['[data-type="web"]', '[data-pos]']);
  const AD_CONTAINER_SELECTOR = [
    '[data-type="ad"]',
    '[data-placement-id]',
    '[data-advertiser-id]',
    '[data-campaign-id]',
    '#ads',
    '#ads-top',
    '#ads-bottom',
    '.sponsored-label',
  ].join(', ');
  const TITLE_LIKE_SELECTOR = [
    'h1',
    'h2',
    'h3',
    'h4',
    '[role="heading"]',
    '[class*="search-snippet-title"]',
    '[class*="title"]',
  ].join(', ');
  const FALLBACK_TITLE_SELECTOR = [
    'h1',
    'h2',
    'h3',
    'h4',
    '[role="heading"]',
    '[class*="search-snippet-title"]',
    '[class~="title"]',
  ].join(', ');
  const FALLBACK_SCOPE_SELECTORS = Object.freeze(['main', '[role="main"]']);
  const MIN_FALLBACK_CANDIDATES = 2;

  /**
   * Extracts the raw query from a Brave web search URL.
   *
   * @param {URL} parsedUrl Parsed page URL.
   * @returns {string | null}
   */
  function getSearchQuery(parsedUrl) {
    if (parsedUrl.hostname.toLowerCase() !== 'search.brave.com') {
      return null;
    }

    if (!/^\/search\/?$/.test(parsedUrl.pathname)) {
      return null;
    }

    const query = parsedUrl.searchParams.get('q');
    if (query == null || query.trim().length === 0) {
      return null;
    }

    return query;
  }

  /**
   * Resolves a result anchor to a direct URL or Brave's own redirect URL.
   *
   * Brave cloaks outgoing links as /go/v1#<token>. Navigating to that URL lets
   * Brave's own code perform the redirect, so the cloaked URL is preserved.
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

    const host = parsedLink.hostname.toLowerCase();
    if (host === 'search.brave.com') {
      const isRedirect = parsedLink.pathname === '/go' || parsedLink.pathname.startsWith('/go/');
      return isRedirect ? parsedLink.href : null;
    }

    return parsedLink.href;
  }

  /**
   * Checks whether an anchor has a navigable href value.
   *
   * @param {Element} anchor Anchor element.
   * @returns {boolean}
   */
  function hasNavigableHref(anchor) {
    const href = anchor.getAttribute('href');
    return Boolean(href?.trim() && !href.trim().startsWith('#'));
  }

  /**
   * Scores anchors inside a web result card and returns the title link.
   *
   * The title link usually comes first and wraps both the site name and title.
   * If Brave separates the site link from the title link, the title-shaped
   * anchor is still preferred over the first plain link.
   *
   * @param {Element} card Web result card.
   * @returns {Element | null}
   */
  function findTitleAnchor(card) {
    const anchors = [...card.querySelectorAll('a[href]')].filter((anchor) => {
      if (dom.isHidden(anchor) || dom.isInChromeRegion(anchor)) {
        return false;
      }
      if (!hasNavigableHref(anchor)) {
        return false;
      }
      return dom.getAnchorText(anchor).length > 0;
    });

    if (anchors.length === 0) {
      return null;
    }

    const titled = anchors.find((anchor) => Boolean(anchor.querySelector(TITLE_LIKE_SELECTOR)));
    if (titled) {
      return titled;
    }

    return anchors.find((anchor) => dom.getAnchorText(anchor).length >= 2) || anchors[0];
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

    const titleElement = anchor.querySelector(TITLE_LIKE_SELECTOR);
    const titleText = titleElement ? dom.normalizeText(titleElement.textContent) : '';
    return {
      engineId: ENGINE_ID,
      anchor,
      url: targetUrl,
      title: titleText || dom.getAnchorText(anchor),
    };
  }

  /**
   * Checks whether a candidate container can act as a result card.
   *
   * @param {Element} card Candidate card element.
   * @param {string} selector Selector that produced the card.
   * @returns {boolean}
   */
  function isUsableCard(card, selector) {
    if (dom.isHidden(card) || card.closest(AD_CONTAINER_SELECTOR)) {
      return false;
    }

    const dataType = card.getAttribute('data-type');
    if (dataType && dataType !== 'web') {
      return false;
    }

    if (selector === '[data-pos]') {
      const parentCard = card.parentElement?.closest('[data-pos]');
      if (parentCard) {
        return false;
      }
    }

    return true;
  }

  /**
   * Conservative fallback for pages where both data-type and data-pos markers
   * are gone. It requires at least two title-shaped links in the main column so
   * a verification or error page with a single help link cannot be mistaken for
   * a results page.
   *
   * @param {Document} document Search results document.
   * @param {URL} currentUrl Current search page URL.
   * @returns {object | null}
   */
  function findFallbackResult(document, currentUrl) {
    const scopes = dom.resolveScopes(document, FALLBACK_SCOPE_SELECTORS);
    for (const scope of scopes) {
      const candidates = [];

      for (const anchor of scope.querySelectorAll('a[href]')) {
        if (dom.isHidden(anchor) || dom.isInChromeRegion(anchor)) {
          continue;
        }
        if (anchor.closest(AD_CONTAINER_SELECTOR)) {
          continue;
        }
        if (dom.getAnchorText(anchor).length === 0) {
          continue;
        }
        if (!anchor.querySelector(FALLBACK_TITLE_SELECTOR)) {
          continue;
        }

        const result = buildResult(anchor, currentUrl);
        if (result) {
          candidates.push(result);
        }
        if (candidates.length >= MIN_FALLBACK_CANDIDATES) {
          return candidates[0];
        }
      }
    }

    return null;
  }

  /**
   * Finds the first organic web result card.
   *
   * @param {Document} document Search results document.
   * @param {URL} currentUrl Current search page URL.
   * @returns {object | null}
   */
  function findFirstOrganicResult(document, currentUrl) {
    for (const selector of CARD_SELECTORS) {
      for (const card of document.querySelectorAll(selector)) {
        if (!isUsableCard(card, selector)) {
          continue;
        }

        const anchor = findTitleAnchor(card);
        if (!anchor) {
          if (selector === '[data-type="web"]') {
            return null;
          }
          continue;
        }

        const result = buildResult(anchor, currentUrl);
        if (selector === '[data-type="web"]') {
          return result;
        }
        if (result) {
          return result;
        }
      }
    }

    return findFallbackResult(document, currentUrl);
  }

  return Object.freeze({
    id: ENGINE_ID,
    label: ENGINE_LABEL,
    getSearchQuery,
    findFirstOrganicResult,
    resolveResultUrl,
  });
});
