/**
 * Manifest V3 definition. Consumed by scripts/build.mjs which serializes it to
 * dist/manifest.json. Kept as typed source so permission changes are reviewable.
 *
 * Non-negotiable: permissions are exactly activeTab, scripting, storage.
 * There are NO host_permissions and NO declarative content_scripts — the content
 * script is injected on demand via chrome.scripting after a user gesture.
 */
import { APP_VERSION } from "./version.js";

export const manifest: chrome.runtime.ManifestV3 = {
  manifest_version: 3,
  name: "Media Gallery Viewer (for Reddit)",
  version: APP_VERSION,
  description:
    "Overlay a fast, responsive media gallery on the current Reddit subreddit or user feed. Local-only, no login, no tracking.",
  // Justified by: chrome.scripting.executeScript with `files`, chrome.action.onClicked,
  // and chrome.storage.local — all stable since Chrome 102+. Shadow DOM + modern CSS
  // used by the overlay are well supported from Chrome 109.
  minimum_chrome_version: "109",
  permissions: ["activeTab", "scripting", "storage"],
  action: {
    default_title: "Open Media Gallery Viewer (for Reddit)",
    default_icon: {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    },
  },
  background: {
    service_worker: "service-worker.js",
    type: "module",
  },
  icons: {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png",
  },
  // The injected content bundle must be reachable by the injection call; it is an
  // extension resource but never fetched by web pages. No web_accessible_resources
  // are needed because the UI renders inline via injected code, not via page fetch.
};

export default manifest;
