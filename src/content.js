/**
 * Browser entry point for the Yell content script.
 *
 * All modules are loaded by the manifest as classic scripts in dependency
 * order, so this file only wires them to the live page.
 *
 * @param {Window} root Global browser object.
 */
(function bootContentScript(root) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = Object.freeze({});
    return;
  }

  try {
    const registry = root.yell?.engines?.registry;
    const controller = root.yell?.controller;
    if (!registry || !controller) {
      throw new Error('Yell modules failed to load.');
    }

    controller.start({
      document: root.document,
      window: root,
      registry,
      logger: root.console,
    });
  } catch (error) {
    root.console.error('[Yell] Failed to start the extension content script.', error);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
