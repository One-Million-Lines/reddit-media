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
const LOG = '[RMG]';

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
  if (tab.id == null) {
    console.error(LOG, 'handleActionClick: tab has no id — cannot inject');
    return;
  }

  if (!isAllowedRedditUrl(tab.url)) {
    console.warn(LOG, 'handleActionClick: URL not allowed (not a supported Reddit page) — tab:', tab.id);
    await flashError(tab.id);
    return;
  }

  console.log(LOG, 'injecting content script into tab:', tab.id);
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [CONTENT_SCRIPT],
    });
    console.log(LOG, 'content script injected successfully — tab:', tab.id);
  } catch (err) {
    // activeTab may be unavailable (e.g., restricted page) — surface an error.
    console.error(LOG, 'injection failed — tab:', tab.id, '—', (err as Error)?.message ?? err);
    await flashError(tab.id);
  }
}

// Registered synchronously at module load per MV3 lifecycle requirements.
chrome.action.onClicked.addListener((tab) => {
  void handleActionClick(tab);
});

// Handle the auto-trigger message sent by the auto-trigger content script when
// the page URL contains ?view=redditgallery. The sender.tab is the originating
// Reddit tab, so we reuse the same injection logic as a toolbar-button click.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "auto-trigger" && sender.tab != null) {
    void handleActionClick(sender.tab);
  }
});
