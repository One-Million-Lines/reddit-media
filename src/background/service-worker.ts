/**
 * Extension service worker. Stateless and event-driven: all listeners are
 * registered synchronously at module load, and no feed state is kept here.
 *
 * Responsibility: on the toolbar click (a user gesture that grants activeTab),
 * validate the active tab URL against the Reddit allow-list and inject the
 * bundled content script. The content script itself enforces the single-instance
 * toggle and re-validates the URL as defense in depth.
 */
import { isAllowedRedditUrl } from "../content/shared/url-policy.js";

const CONTENT_SCRIPT = "content.js";

async function flashError(tabId: number): Promise<void> {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#ef5350" });
    await chrome.action.setBadgeText({ tabId, text: "!" });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: "" }).catch(() => undefined);
    }, 2500);
  } catch {
    /* badge is best-effort */
  }
}

async function handleActionClick(tab: chrome.tabs.Tab): Promise<void> {
  if (tab.id == null) return;

  if (!isAllowedRedditUrl(tab.url)) {
    // Not a supported Reddit page (or a lookalike domain): do not inject.
    await flashError(tab.id);
    return;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [CONTENT_SCRIPT],
    });
  } catch (err) {
    // activeTab may be unavailable (e.g., restricted page) — surface an error.
    console.error("[RMG] injection failed:", (err as Error)?.message ?? err);
    await flashError(tab.id);
  }
}

// Registered synchronously at module load per MV3 lifecycle requirements.
chrome.action.onClicked.addListener((tab) => {
  void handleActionClick(tab);
});
