/**
 * Per-browser Manifest V3 generator.
 *
 * The same JS build output works for every browser; only the manifest differs:
 *   - Chrome / Edge: service_worker (module), minimum_chrome_version.
 *   - Firefox:       background.scripts array, browser_specific_settings.gecko,
 *                    no minimum_chrome_version (not understood by Firefox).
 *
 * Erasable-only syntax so Node build scripts can import it directly.
 */
import { APP_VERSION } from "./version.js";

export type BuildTarget = "chrome" | "edge" | "firefox";

export const MIN_CHROME_VERSION = "109";
export const MIN_FIREFOX_VERSION = "121.0";
export const GECKO_ID = "reddit-media@onemillionlines.com";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Manifest = Record<string, any>;

const ICONS: Manifest = {
  "16": "icons/icon-16.png",
  "32": "icons/icon-32.png",
  "48": "icons/icon-48.png",
  "128": "icons/icon-128.png",
};

// Non-negotiable: no host_permissions.
// The main content script is injected on demand via chrome.scripting after a user gesture.
// A separate lightweight auto-trigger content script is declared statically so it can
// detect the ?view=redditgallery URL parameter and request gallery activation on load.
const BASE_PERMISSIONS = ["activeTab", "scripting", "storage"];

/** Declarative content script that activates via URL parameter. */
const AUTO_TRIGGER_CONTENT_SCRIPT = {
  matches: ["*://www.reddit.com/*"],
  js: ["auto-trigger.js"],
  run_at: "document_idle",
};

export function buildManifest(target: BuildTarget): Manifest {
  const base: Manifest = {
    manifest_version: 3,
    name: "__MSG_extName__",
    short_name: "__MSG_extShortName__",
    version: APP_VERSION,
    description: "__MSG_extDesc__",
    default_locale: "en",
    action: {
      default_title: "__MSG_actionTitle__",
      default_icon: ICONS,
    },
    icons: ICONS,
    permissions: BASE_PERMISSIONS,
    content_scripts: [AUTO_TRIGGER_CONTENT_SCRIPT],
  };

  if (target === "firefox") {
    return {
      ...base,
      background: {
        scripts: ["service-worker.js"],
        type: "module",
      },
      browser_specific_settings: {
        gecko: {
          id: GECKO_ID,
          strict_min_version: MIN_FIREFOX_VERSION,
        },
      },
    };
  }

  // Chrome and Edge — identical Chromium-based manifest.
  return {
    ...base,
    // Justified by: chrome.scripting.executeScript, chrome.action.onClicked,
    // chrome.storage.local — all stable since Chrome 102+.
    minimum_chrome_version: MIN_CHROME_VERSION,
    background: {
      service_worker: "service-worker.js",
      type: "module",
    },
  };
}

// Default export kept for backwards-compat with any script importing mod.default.
export const manifest: Manifest = buildManifest("chrome");
export default manifest;
