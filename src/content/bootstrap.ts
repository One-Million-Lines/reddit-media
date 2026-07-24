/**
 * Injected bootstrap. This is the entry point executed by chrome.scripting in the
 * page's isolated content-script world. It enforces a single-instance guard,
 * creates an isolated Shadow DOM host, injects the bundled stylesheet, and starts
 * the application. Re-injection toggles the overlay off.
 *
 * No state is exposed on `window`; the only marker is the host element itself.
 */
import styles from "./ui/styles.css";
import { AppController } from "./app-controller.js";
import { isAllowedRedditUrl } from "./shared/url-policy.js";
import { log } from "./shared/logging.js";

const HOST_ID = "reddit-media-gallery-host";

interface ControllerHost extends HTMLElement {
  __rmgController?: AppController;
}

function toggleOrStart(): void {
  // Defense in depth: the service worker already validated the URL, but the
  // content script re-checks so it can never run on a non-allow-listed page.
  if (!isAllowedRedditUrl(location.href)) {
    log.warn("refusing to run on non-allow-listed page");
    return;
  }

  const existing = document.getElementById(HOST_ID) as ControllerHost | null;
  if (existing) {
    // Second activation → toggle the overlay off with full cleanup.
    try {
      existing.__rmgController?.destroy();
    } catch (err) {
      log.error("teardown failed; removing host");
      existing.remove();
    }
    return;
  }

  const host = document.createElement("div") as ControllerHost;
  host.id = HOST_ID;
  host.setAttribute("data-rmg", "");
  // Keep the host itself out of layout; the overlay inside is fixed-position.
  host.style.setProperty("all", "initial");
  host.style.setProperty("position", "fixed");
  host.style.setProperty("inset", "0");
  host.style.setProperty("z-index", "2147483646");

  const shadow = host.attachShadow({ mode: "open" });
  const styleEl = document.createElement("style");
  styleEl.textContent = styles as unknown as string;
  shadow.appendChild(styleEl);

  (document.documentElement || document.body).appendChild(host);

  const controller = new AppController(shadow);
  host.__rmgController = controller;

  // Release the reference and host when the page unloads.
  const onUnload = () => {
    try {
      controller.destroy();
    } catch {
      /* ignore */
    }
  };
  window.addEventListener("pagehide", onUnload, { once: true });

  void controller.start().catch((err) => {
    log.error("startup failed");
    controller.destroy();
  });
}

toggleOrStart();
