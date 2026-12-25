/**
 * Page controller that detects the trailing "!" trigger and redirects to the
 * first organic result.
 *
 * The controller handles dynamically rendered results, in-place search changes,
 * timeouts, and navigation safety checks. Browser wiring lives in content.js.
 */
(function initializeControllerModule(root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./query.js'));
    return;
  }

  root.yell = root.yell || {};
  root.yell.controller = factory(root.yell.query);
  /**
   * Builds the page controller API.
   *
   * @param {object} query Query parsing helpers.
   * @returns {object}
   */
})(typeof globalThis !== 'undefined' ? globalThis : this, function createControllerModule(query) {
  'use strict';

  const DEFAULT_DEBOUNCE_MS = 50;
  const DEFAULT_POLL_INTERVAL_MS = 250;
  const DEFAULT_RESULT_TIMEOUT_MS = 12000;
  const DEFAULT_MIN_NAVIGATION_DELAY_MS = 100;
  const DEFAULT_MAX_NAVIGATION_DELAY_MS = 500;

  /**
   * Writes a namespaced message without letting a broken logger stop Yell.
   *
   * @param {object} logger Console-like logger.
   * @param {'info' | 'warn' | 'error'} level Log level.
   * @param {string} message Message text.
   * @param {unknown} [detail] Optional error or detail object.
   * @returns {void}
   */
  function writeLog(logger, level, message, detail) {
    if (!logger || typeof logger[level] !== 'function') {
      return;
    }

    try {
      if (detail === undefined) {
        logger[level](`[Yell] ${message}`);
      } else {
        logger[level](`[Yell] ${message}`, detail);
      }
    } catch {
      return;
    }
  }

  /**
   * Picks a random integer delay within the configured navigation window.
   *
   * @param {() => number} random Random source returning values in [0, 1).
   * @param {number} [minMs] Minimum delay in milliseconds.
   * @param {number} [maxMs] Maximum delay in milliseconds.
   * @returns {number} Delay in milliseconds, inclusive of both bounds.
   */
  function chooseNavigationDelay(
    random = Math.random,
    minMs = DEFAULT_MIN_NAVIGATION_DELAY_MS,
    maxMs = DEFAULT_MAX_NAVIGATION_DELAY_MS,
  ) {
    const lowerBound = Math.max(0, Math.ceil(Number(minMs) || 0));
    const upperBound = Math.max(lowerBound, Math.ceil(Number(maxMs) || 0));
    const sample = Number(random());
    const normalizedSample = Number.isFinite(sample)
      ? Math.min(Math.max(sample, 0), 0.999999999)
      : 0;
    return lowerBound + Math.floor(normalizedSample * (upperBound - lowerBound + 1));
  }

  /**
   * Determines whether a URL should trigger a redirect and which engine owns it.
   *
   * A clean search URL triggers when it carries Yell's local navigation marker.
   * A raw trailing bang without the marker is still accepted as a fallback for
   * navigations that bypassed the declarativeNetRequest rewrite.
   *
   * @param {string} urlString Current page URL.
   * @param {object} registry Engine registry.
   * @returns {object} Location information with an `active` flag.
   */
  function inspectLocation(urlString, registry) {
    const match = registry.engineForUrl(urlString);
    if (!match) {
      return { active: false, reason: 'unsupported' };
    }

    const bang = query.parseBangQuery(match.rawQuery);
    const markerPresent = query.hasNavigationMarker(match.parsedUrl.hash);
    const shouldTrigger = markerPresent || bang.active;
    if (!shouldTrigger || bang.searchTerm.length === 0) {
      return {
        active: false,
        reason: 'inactive',
        engineId: match.engine.id,
        engineLabel: match.engine.label,
        rawQuery: match.rawQuery,
      };
    }

    const cleanUrl = new URL(match.parsedUrl.href);
    cleanUrl.hash = '';
    return {
      active: true,
      reason: 'active',
      engineId: match.engine.id,
      engineLabel: match.engine.label,
      rawQuery: match.rawQuery,
      searchTerm: bang.searchTerm,
      url: cleanUrl.href,
      markerPresent,
      legacyBang: bang.active && !markerPresent,
      engine: match.engine,
    };
  }

  /**
   * Blocks navigations to non-HTTP(S) URLs or back to the current document.
   *
   * @param {string} targetUrl Candidate navigation target.
   * @param {string} currentHref Current page URL.
   * @returns {boolean}
   */
  function isSafeNavigationTarget(targetUrl, currentHref) {
    let target;
    let current;
    try {
      target = new URL(targetUrl);
      current = new URL(currentHref);
    } catch {
      return false;
    }

    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return false;
    }

    const withoutFragment = (parsedUrl) =>
      `${parsedUrl.origin}${parsedUrl.pathname}${parsedUrl.search}`;
    return withoutFragment(target) !== withoutFragment(current);
  }

  /**
   * Runs the engine adapter for an active location and validates its target.
   *
   * @param {object} locationInfo Result from inspectLocation.
   * @param {Document} document Search results document.
   * @returns {object | null}
   */
  function findResultForLocation(locationInfo, document) {
    if (!locationInfo?.active || !locationInfo.engine) {
      return null;
    }

    const result = locationInfo.engine.findFirstOrganicResult(document, new URL(locationInfo.url));
    if (!result || !isSafeNavigationTarget(result.url, locationInfo.url)) {
      return null;
    }

    return result;
  }

  /**
   * Starts watching a search results page for a bang query and its first
   * organic result.
   *
   * @param {object} options Runtime dependencies and tuning values.
   * @param {Document} options.document Page document.
   * @param {Window} [options.window] Page window, defaults to document.defaultView.
   * @param {object} options.registry Engine registry.
   * @param {object} [options.logger] Console-like logger.
   * @param {number} [options.debounceMs] DOM mutation debounce.
   * @param {number} [options.pollIntervalMs] URL and fallback polling interval.
   * @param {number} [options.resultTimeoutMs] Time to wait for an organic result.
   * @param {number} [options.minNavigationDelayMs] Minimum delay before redirect.
   * @param {number} [options.maxNavigationDelayMs] Maximum delay before redirect.
   * @param {() => number} [options.random] Random source for the redirect delay.
   * @param {Function} [options.setTimeout] Timer injection for tests.
   * @param {Function} [options.clearTimeout] Timer injection for tests.
   * @param {Function} [options.setInterval] Timer injection for tests.
   * @param {Function} [options.clearInterval] Timer injection for tests.
   * @param {Function} [options.MutationObserver] Observer injection for tests.
   * @param {Function} [options.getHref] Current URL provider.
   * @param {Function} [options.replaceLocation] Navigation function.
   * @param {Function} [options.reloadPage] Reload function for SPA queries.
   * @param {History} [options.history] History API used to remove the marker.
   * @returns {{ stop: () => void }}
   */
  function start(options) {
    if (!options || typeof options !== 'object') {
      throw new TypeError('Yell requires start options.');
    }

    const document = options.document;
    const window = options.window || (document ? document.defaultView : null);
    const registry = options.registry;
    if (!document || !window || !registry) {
      throw new TypeError('Yell requires a document, window, and engine registry.');
    }

    const logger = options.logger || window.console || console;
    const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const resultTimeoutMs = options.resultTimeoutMs ?? DEFAULT_RESULT_TIMEOUT_MS;
    const minNavigationDelayMs = Math.max(
      0,
      options.minNavigationDelayMs ?? DEFAULT_MIN_NAVIGATION_DELAY_MS,
    );
    const maxNavigationDelayMs = Math.max(
      minNavigationDelayMs,
      options.maxNavigationDelayMs ?? DEFAULT_MAX_NAVIGATION_DELAY_MS,
    );
    const random = typeof options.random === 'function' ? options.random : Math.random;
    const scheduleTimeout =
      options.setTimeout || ((callback, delay) => window.setTimeout(callback, delay));
    const cancelTimeout = options.clearTimeout || ((timer) => window.clearTimeout(timer));
    const scheduleInterval =
      options.setInterval || ((callback, delay) => window.setInterval(callback, delay));
    const cancelInterval = options.clearInterval || ((timer) => window.clearInterval(timer));
    const MutationObserverImpl =
      options.MutationObserver !== undefined ? options.MutationObserver : window.MutationObserver;
    const getHref = options.getHref || (() => window.location.href);
    const replaceLocation = options.replaceLocation || ((url) => window.location.replace(url));
    const reloadPage = options.reloadPage || (() => window.location.reload());
    const historyApi = options.history !== undefined ? options.history : window.history;

    let stopped = false;
    let navigated = false;
    let initialLocationChecked = false;
    let initialLocationInfo = null;
    let hasInitialLocationInfo = false;
    let activeLocation = null;
    let activeSignature = null;
    let markerActivatedSignature = null;
    let exhaustedSignature = null;
    let debounceTimer = null;
    let timeoutTimer = null;
    let pendingNavigationTimer = null;
    let pollTimer = null;
    let observer = null;

    /**
     * Cancels the pending DOM-debounce scan.
     *
     * @returns {void}
     */
    function clearDebounceTimer() {
      if (debounceTimer !== null) {
        cancelTimeout(debounceTimer);
        debounceTimer = null;
      }
    }

    /**
     * Cancels the pending no-result timeout.
     *
     * @returns {void}
     */
    function clearTimeoutTimer() {
      if (timeoutTimer !== null) {
        cancelTimeout(timeoutTimer);
        timeoutTimer = null;
      }
    }

    /**
     * Cancels the pending randomized navigation delay.
     *
     * @returns {void}
     */
    function clearPendingNavigation() {
      if (pendingNavigationTimer !== null) {
        cancelTimeout(pendingNavigationTimer);
        pendingNavigationTimer = null;
      }
    }

    /**
     * Cancels all timers that belong to the current active query.
     *
     * @returns {void}
     */
    function clearActiveTimers() {
      clearDebounceTimer();
      clearTimeoutTimer();
      clearPendingNavigation();
    }

    /**
     * Stops observing the page and cancels every pending timer.
     *
     * @returns {void}
     */
    function stop() {
      if (stopped) {
        return;
      }

      stopped = true;
      clearActiveTimers();

      if (pollTimer !== null) {
        cancelInterval(pollTimer);
        pollTimer = null;
      }

      if (observer) {
        try {
          observer.disconnect();
        } catch (error) {
          writeLog(logger, 'error', 'Could not disconnect the DOM observer.', error);
        }
        observer = null;
      }
    }

    /**
     * Builds a stable identity for an engine and raw query pair.
     *
     * @param {object} locationInfo Result from inspectLocation.
     * @returns {string}
     */
    function signatureFor(locationInfo) {
      return `${locationInfo.engineId}\u0000${locationInfo.rawQuery}`;
    }

    /**
     * Replaces the current page with a validated first organic result.
     *
     * @param {object} result Engine result with a target URL.
     * @returns {void}
     */
    function navigateTo(result) {
      if (stopped || navigated) {
        return;
      }

      if (!isSafeNavigationTarget(result.url, getHref())) {
        writeLog(logger, 'error', `Refusing to navigate to an unsafe target: ${result.url}`);
        return;
      }

      navigated = true;
      writeLog(
        logger,
        'info',
        `Opening the first organic ${result.engineId} result for "${activeLocation.searchTerm}": ${result.url}`,
      );
      stop();
      try {
        replaceLocation(result.url);
      } catch (error) {
        writeLog(logger, 'error', 'Navigation to the first organic result failed.', error);
      }
    }

    /**
     * Reads the current first organic result and reports adapter failures once
     * per query.
     *
     * @returns {object | null}
     */
    function readActiveResult() {
      if (!activeLocation) {
        return null;
      }

      try {
        return findResultForLocation(activeLocation, document);
      } catch (error) {
        exhaustedSignature = activeSignature;
        clearTimeoutTimer();
        writeLog(
          logger,
          'error',
          `Could not inspect ${activeLocation.engineLabel} results.`,
          error,
        );
        return null;
      }
    }

    /**
     * Scans the current DOM for the first organic result and schedules the
     * randomized navigation delay when one is available.
     *
     * @returns {void}
     */
    function scanActive() {
      if (stopped || navigated || !activeLocation) {
        return;
      }

      if (readActiveResult()) {
        scheduleNavigation();
      }
    }

    /**
     * Picks a random delay, then rescans and navigates if the same query is
     * still active and an organic result is still present.
     *
     * @returns {void}
     */
    function scheduleNavigation() {
      if (stopped || navigated || !activeLocation || pendingNavigationTimer !== null) {
        return;
      }

      const delay = chooseNavigationDelay(random, minNavigationDelayMs, maxNavigationDelayMs);
      const signature = activeSignature;
      writeLog(
        logger,
        'info',
        `Found the first organic ${activeLocation.engineLabel} result for "${activeLocation.searchTerm}". Waiting ${delay} ms before opening.`,
      );

      pendingNavigationTimer = scheduleTimeout(() => {
        pendingNavigationTimer = null;
        if (stopped || navigated || !activeLocation || signature !== activeSignature) {
          return;
        }

        const latestResult = readActiveResult();
        if (latestResult) {
          navigateTo(latestResult);
          return;
        }
        if (exhaustedSignature === activeSignature) {
          return;
        }

        scheduleScan();
      }, delay);
    }

    /**
     * Debounces a DOM scan while waiting for results or after mutations.
     *
     * @returns {void}
     */
    function scheduleScan() {
      if (
        stopped ||
        navigated ||
        !activeLocation ||
        debounceTimer !== null ||
        pendingNavigationTimer !== null ||
        exhaustedSignature === activeSignature
      ) {
        return;
      }

      debounceTimer = scheduleTimeout(() => {
        debounceTimer = null;
        if (stopped || exhaustedSignature === activeSignature) {
          return;
        }
        scanActive();
      }, debounceMs);
    }

    /**
     * Starts the timer that gives up on a query when no organic result appears.
     *
     * @returns {void}
     */
    function beginResultTimeout() {
      clearTimeoutTimer();
      const signature = activeSignature;
      const rawQuery = activeLocation.rawQuery;
      const engineLabel = activeLocation.engineLabel;
      const seconds = Math.max(1, Math.round(resultTimeoutMs / 1000));

      timeoutTimer = scheduleTimeout(() => {
        timeoutTimer = null;
        if (stopped || navigated || signature !== activeSignature) {
          return;
        }
        exhaustedSignature = signature;
        writeLog(
          logger,
          'warn',
          `No organic ${engineLabel} result found for "${rawQuery}" within ${seconds} seconds.`,
        );
      }, resultTimeoutMs);
    }

    /**
     * Clears all active-query state and timers.
     *
     * @returns {void}
     */
    function resetActiveLocation() {
      clearActiveTimers();
      activeLocation = null;
      activeSignature = null;
      markerActivatedSignature = null;
      exhaustedSignature = null;
    }

    /**
     * Removes Yell's local-only fragment marker from the address bar before
     * page scripts can observe it.
     *
     * @returns {void}
     */
    function removeNavigationMarker() {
      if (!historyApi || typeof historyApi.replaceState !== 'function') {
        return;
      }

      try {
        const cleanUrl = new URL(getHref());
        cleanUrl.hash = '';
        historyApi.replaceState(historyApi.state, '', cleanUrl.href);
      } catch (error) {
        writeLog(logger, 'error', 'Could not remove the Yell marker from the address bar.', error);
      }
    }

    /**
     * Inspects the current URL, starts watching a new active query, or reloads
     * once when a search query changes in place.
     *
     * @returns {void}
     */
    function evaluateLocation() {
      if (stopped) {
        return;
      }

      let locationInfo;
      if (hasInitialLocationInfo) {
        locationInfo = initialLocationInfo;
        initialLocationInfo = null;
        hasInitialLocationInfo = false;
      } else {
        try {
          locationInfo = inspectLocation(getHref(), registry);
        } catch (error) {
          writeLog(logger, 'error', 'Could not inspect the current page URL.', error);
          return;
        }
      }

      if (!locationInfo.active) {
        const inactiveSignature = locationInfo.engineId
          ? `${locationInfo.engineId}\u0000${locationInfo.rawQuery}`
          : null;
        if (markerActivatedSignature !== null && inactiveSignature === markerActivatedSignature) {
          return;
        }
        if (activeSignature !== null) {
          resetActiveLocation();
        }
        initialLocationChecked = true;
        return;
      }

      const nextSignature = signatureFor(locationInfo);
      if (nextSignature === activeSignature) {
        activeLocation = locationInfo;
        return;
      }

      const changedInPlace = initialLocationChecked && document.readyState !== 'loading';
      if (changedInPlace) {
        clearActiveTimers();
        stop();
        writeLog(
          logger,
          'info',
          'Search changed without a page load. Reloading to read fresh results.',
        );
        try {
          reloadPage();
        } catch (error) {
          writeLog(logger, 'error', 'Could not reload the updated search page.', error);
        }
        return;
      }

      resetActiveLocation();
      activeLocation = locationInfo;
      activeSignature = nextSignature;
      markerActivatedSignature = locationInfo.markerPresent ? nextSignature : null;
      initialLocationChecked = true;
      navigated = false;

      scanActive();
      if (!stopped && activeLocation && !navigated) {
        beginResultTimeout();
      }
    }

    /**
     * Handles DOM mutations and polling ticks without doing work after stop.
     *
     * @returns {void}
     */
    function handleDomActivity() {
      if (stopped) {
        return;
      }

      evaluateLocation();
      if (!stopped && activeLocation && exhaustedSignature !== activeSignature) {
        scheduleScan();
      }
    }

    try {
      initialLocationInfo = inspectLocation(getHref(), registry);
      hasInitialLocationInfo = true;
    } catch (error) {
      writeLog(logger, 'error', 'Could not inspect the current page URL.', error);
    }

    if (hasInitialLocationInfo && initialLocationInfo.markerPresent) {
      removeNavigationMarker();
    }

    evaluateLocation();

    if (!stopped) {
      try {
        if (typeof MutationObserverImpl === 'function') {
          const observerTarget = document.documentElement || document;
          observer = new MutationObserverImpl(handleDomActivity);
          observer.observe(observerTarget, { childList: true, subtree: true });
        }
      } catch (error) {
        writeLog(logger, 'error', 'Could not start observing search results.', error);
      }
    }

    if (!stopped) {
      pollTimer = scheduleInterval(() => {
        if (!stopped) {
          handleDomActivity();
        }
      }, pollIntervalMs);
    }

    return Object.freeze({ stop });
  }

  return Object.freeze({
    start,
    inspectLocation,
    findResultForLocation,
    isSafeNavigationTarget,
    chooseNavigationDelay,
  });
});
