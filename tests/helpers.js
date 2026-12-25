/**
 * Shared jsdom helpers for tests.
 */
'use strict';

const { JSDOM } = require('jsdom');

/**
 * Wraps body markup in a minimal HTML document.
 *
 * @param {string} bodyMarkup Markup placed inside body.
 * @param {string} [lang] Document language.
 * @returns {string}
 */
function htmlDocument(bodyMarkup, lang = 'en') {
  return `<!doctype html><html lang="${lang}"><head><title>Search</title></head><body>${bodyMarkup}</body></html>`;
}

/**
 * Parses HTML into a jsdom page.
 *
 * @param {string} html Full HTML document.
 * @param {string} url Page URL.
 * @returns {{ dom: JSDOM, window: Window, document: Document, url: URL }}
 */
function loadPage(html, url) {
  const dom = new JSDOM(html, { url, contentType: 'text/html' });
  return {
    dom,
    window: dom.window,
    document: dom.window.document,
    url: new URL(url),
  };
}

/**
 * Removes attributes from every element in a document.
 *
 * @param {Document} document Page document.
 * @param {string[]} attributeNames Attributes to remove.
 * @returns {void}
 */
function stripAttributes(document, attributeNames) {
  for (const element of document.querySelectorAll('*')) {
    for (const attributeName of attributeNames) {
      element.removeAttribute(attributeName);
    }
  }
}

/**
 * Creates an in-memory console-like logger for controller tests.
 *
 * @returns {{ infos: unknown[][], warns: unknown[][], errors: unknown[][], info: Function, warn: Function, error: Function }}
 */
function createTestLogger() {
  const infos = [];
  const warns = [];
  const errors = [];
  return {
    infos,
    warns,
    errors,
    info(...args) {
      infos.push(args);
    },
    warn(...args) {
      warns.push(args);
    },
    error(...args) {
      errors.push(args);
    },
  };
}

/**
 * Waits for pending timers and DOM callbacks to run.
 *
 * @param {number} milliseconds Delay in milliseconds.
 * @returns {Promise<void>}
 */
function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

module.exports = {
  htmlDocument,
  loadPage,
  stripAttributes,
  createTestLogger,
  delay,
};
