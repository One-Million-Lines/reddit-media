import { describe, it, expect, afterEach } from "vitest";
import { AppController } from "../../src/content/app-controller.js";
import * as fx from "../fixtures/reddit-dom.js";

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

interface ControllerHost extends HTMLElement {
  __rmgController?: AppController;
}

/** Mirrors the single-instance guard used by bootstrap.ts, without importing the
 *  CSS-bearing bootstrap module (not resolvable under vitest). */
function mountOverlay(): { host: ControllerHost; controller: AppController } {
  const host = document.createElement("div") as ControllerHost;
  host.id = "reddit-media-gallery-host";
  const shadow = host.attachShadow({ mode: "open" });
  (document.documentElement || document.body).appendChild(host);
  const controller = new AppController(shadow);
  host.__rmgController = controller;
  return { host, controller };
}

describe("AppController lifecycle", () => {
  afterEach(() => {
    document.getElementById("reddit-media-gallery-host")?.remove();
    document.body.innerHTML = "";
  });

  it("mounts exactly one overlay and collects existing media", async () => {
    const feed = fx.feedWith(fx.singleImagePost(), fx.galleryPost(), fx.gifPost());
    document.body.appendChild(feed);

    const { host, controller } = mountOverlay();
    await controller.start();
    await delay(60);

    const roots = host.shadowRoot!.querySelectorAll(".rmg-root");
    expect(roots).toHaveLength(1);
    // Three media posts should produce three cards.
    expect(host.shadowRoot!.querySelectorAll(".rmg-card").length).toBe(3);

    controller.destroy();
  });

  it("single-instance guard: a second activation toggles the overlay off", async () => {
    const feed = fx.feedWith(fx.singleImagePost());
    document.body.appendChild(feed);

    // First activation.
    const existing = document.getElementById(
      "reddit-media-gallery-host",
    ) as ControllerHost | null;
    expect(existing).toBeNull();
    const { host, controller } = mountOverlay();
    await controller.start();
    await delay(40);
    expect(document.getElementById("reddit-media-gallery-host")).not.toBeNull();

    // Second activation finds the host and tears it down (toggle off).
    const found = document.getElementById(
      "reddit-media-gallery-host",
    ) as ControllerHost;
    found.__rmgController?.destroy();
    expect(document.getElementById("reddit-media-gallery-host")).toBeNull();
    // Avoid unused-var lint on host.
    expect(host.isConnected).toBe(false);
  });

  it("full cleanup removes the host and is idempotent", async () => {
    const feed = fx.feedWith(fx.singleImagePost());
    document.body.appendChild(feed);
    const { host, controller } = mountOverlay();
    await controller.start();
    await delay(40);

    controller.destroy();
    expect(host.isConnected).toBe(false);
    // Second destroy must not throw.
    expect(() => controller.destroy()).not.toThrow();
  });

  it("opens and closes the lightbox, restoring the card", async () => {
    const feed = fx.feedWith(fx.singleImagePost(), fx.galleryPost());
    document.body.appendChild(feed);
    const { host, controller } = mountOverlay();
    await controller.start();
    await delay(60);

    const card = host.shadowRoot!.querySelector<HTMLElement>(".rmg-card");
    expect(card).not.toBeNull();
    card!.click();
    expect(host.shadowRoot!.querySelector(".rmg-lightbox")).not.toBeNull();

    // Escape closes the lightbox (handled on document).
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(host.shadowRoot!.querySelector(".rmg-lightbox")).toBeNull();
    // The overlay itself remains open.
    expect(host.shadowRoot!.querySelector(".rmg-root")).not.toBeNull();

    controller.destroy();
  });

  it("shows a loading state while it searches for a feed", async () => {
    // No feed appended to the document.
    const { host, controller } = mountOverlay();
    void controller.start();
    await delay(60); // shell + first render happen well before the retry budget
    const statusText = host.shadowRoot!.textContent ?? "";
    expect(statusText).toMatch(/Loading Reddit feed|Collecting media/i);
    controller.destroy(); // cancels the pending bounded retries
  });
});
