/**
 * Auto-trigger content script. Runs on all allowed Reddit pages at document_idle.
 *
 * When the URL contains the query parameter `view=redditgallery`, sends a message
 * to the service worker so it can inject the main content script and open the
 * media gallery — identical to the user clicking the toolbar button.
 *
 * Handles two reliability issues:
 * 1. Background tabs — Chrome throttles JS timers in inactive tabs, causing the
 *    feed-location retries in the app-controller to exhaust before the Reddit SPA
 *    finishes rendering. Fix: defer the trigger until the tab is visible.
 * 2. Transient service-worker unavailability — if the service worker hasn't woken
 *    yet, sendMessage rejects. Fix: retry once after a short delay.
 *
 * This script is intentionally tiny so it has negligible impact on pages that
 * do not carry the parameter.
 */

const TRIGGER_VALUE = "redditgallery";

(function autoTrigger() {
  try {
    const params = new URLSearchParams(location.search);
    if (params.get("view") !== TRIGGER_VALUE) return;

    if (document.visibilityState === "visible") {
      sendTrigger();
    } else {
      // Tab opened in the background — wait for it to become active so that
      // the app-controller's feed-location retries run at full speed.
      const onVisible = () => {
        if (document.visibilityState !== "visible") return;
        document.removeEventListener("visibilitychange", onVisible);
        sendTrigger();
      };
      document.addEventListener("visibilitychange", onVisible);
    }
  } catch {
    /* extension context invalidated — ignore */
  }
})();

function sendTrigger(): void {
  chrome.runtime
    .sendMessage({ type: "auto-trigger" })
    .catch(() => {
      // Service worker was not yet ready — retry once after a short pause.
      setTimeout(() => {
        chrome.runtime.sendMessage({ type: "auto-trigger" }).catch(() => undefined);
      }, 600);
    });
}
