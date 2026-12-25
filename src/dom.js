/**
 * DOM heuristics shared by search engine adapters.
 *
 * These helpers avoid layout-dependent checks so the same code works in Chrome
 * and in jsdom-based tests.
 */
(function initializeDomModule(root, factory) {
  'use strict';

  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    return;
  }

  root.yell = root.yell || {};
  root.yell.dom = api;
  /**
   * Builds the shared DOM heuristic API.
   *
   * @returns {object}
   */
})(typeof globalThis !== 'undefined' ? globalThis : this, function createDomModule() {
  'use strict';

  const CHROME_REGION_SELECTOR = [
    'header',
    'nav',
    'footer',
    'dialog',
    '[role="banner"]',
    '[role="navigation"]',
    '[role="contentinfo"]',
    '[role="search"]',
    '[role="dialog"]',
    '[role="alertdialog"]',
    '[aria-modal="true"]',
  ].join(', ');
  const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6, [role="heading"]';

  /**
   * Collapses whitespace in text content.
   *
   * @param {unknown} value Text to normalize.
   * @returns {string}
   */
  function normalizeText(value) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Detects elements hidden by common markup and inline style patterns.
   *
   * @param {Element | null} element Element to inspect.
   * @returns {boolean}
   */
  function isHidden(element) {
    let current = element;
    while (current && current.nodeType === 1) {
      if (
        current.hidden ||
        current.tagName === 'TEMPLATE' ||
        current.getAttribute('aria-hidden') === 'true'
      ) {
        return true;
      }

      const style = current.style;
      if (
        style &&
        (style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.visibility === 'collapse')
      ) {
        return true;
      }

      current = current.parentElement;
    }
    return false;
  }

  /**
   * Checks whether an element sits inside page chrome rather than results.
   *
   * @param {Element} element Element to inspect.
   * @returns {boolean}
   */
  function isInChromeRegion(element) {
    return Boolean(element.closest(CHROME_REGION_SELECTOR));
  }

  /**
   * Returns a readable text label for an anchor.
   *
   * @param {Element} anchor Anchor element.
   * @returns {string}
   */
  function getAnchorText(anchor) {
    const text = normalizeText(anchor.textContent);
    if (text) {
      return text;
    }
    return normalizeText(anchor.getAttribute('aria-label') || anchor.getAttribute('title') || '');
  }

  /**
   * Checks whether an element contains a heading element.
   *
   * @param {Element} element Element to inspect.
   * @returns {boolean}
   */
  function hasHeading(element) {
    return Boolean(element.querySelector(HEADING_SELECTOR));
  }

  /**
   * Iterates anchors in document order and returns the first result accepted by
   * the supplied callbacks.
   *
   * @param {ParentNode | null} root Scope to scan.
   * @param {object} options Candidate filters and result builder.
   * @param {string} [options.skipContainerSelector] Skip anchors inside ads or
   *   other excluded containers.
   * @param {(anchor: Element) => boolean} [options.acceptAnchor] Structural
   *   title-link heuristic.
   * @param {(anchor: Element) => object | null} options.buildResult Converts an
   *   accepted anchor into a result, or null when it cannot be navigated to.
   * @returns {object | null}
   */
  function findFirstMatchingAnchor(root, options) {
    if (!root || typeof root.querySelectorAll !== 'function') {
      return null;
    }

    const skipContainerSelector = options.skipContainerSelector || '';
    const acceptAnchor = options.acceptAnchor || (() => true);

    for (const anchor of root.querySelectorAll('a[href]')) {
      if (isHidden(anchor) || isInChromeRegion(anchor)) {
        continue;
      }

      if (skipContainerSelector && anchor.closest(skipContainerSelector)) {
        continue;
      }

      if (!acceptAnchor(anchor)) {
        continue;
      }

      const result = options.buildResult(anchor);
      if (result) {
        return result;
      }
    }

    return null;
  }

  /**
   * Collects result scopes from an ordered selector list and appends the
   * document body as a final fallback.
   *
   * @param {Document} document Search results document.
   * @param {string[]} selectors Ordered scope selectors.
   * @returns {Element[]} Existing unique scopes in priority order.
   */
  function resolveScopes(document, selectors) {
    const scopes = [];
    const seen = new Set();

    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        if (!seen.has(element)) {
          seen.add(element);
          scopes.push(element);
        }
      }
    }

    const fallback = document.body || document.documentElement || document;
    if (!seen.has(fallback)) {
      scopes.push(fallback);
    }
    return scopes;
  }

  return Object.freeze({
    normalizeText,
    isHidden,
    isInChromeRegion,
    getAnchorText,
    hasHeading,
    findFirstMatchingAnchor,
    resolveScopes,
  });
});
