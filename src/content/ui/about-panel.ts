/**
 * About panel. A small centered modal inside the overlay showing the extension
 * name, version, a brief description, and a link to the OneMillionLines project.
 * The link opens in a new tab via user action. All text is static and safe.
 */
import { el, svgIcon } from "../shared/dom.js";
import { ICON } from "./icons.js";

/** Version is kept in one place — update here when bumping the manifest. */
export const VERSION = "1.0.0";

export class AboutPanel {
  private root: HTMLElement;
  private focusTrap: (() => void) | null = null;
  private prevFocus: HTMLElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly onClose: () => void,
  ) {
    this.root = el("div", { className: "rmg-about-overlay" });
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "About Media Viewer (for Reddit)");

    const panel = el("div", { className: "rmg-about-panel" });

    // ── Logo / brand ─────────────────────────────────────────────────────────
    const logoRow = el("div", { className: "rmg-about-logo-row" });
    const dot = el("span", { className: "rmg-about-dot" });
    const name = el("span", { className: "rmg-about-name", text: "Media Viewer (for Reddit)" });
    logoRow.appendChild(dot);
    logoRow.appendChild(name);

    // ── Version pill ──────────────────────────────────────────────────────────
    const versionPill = el("span", { className: "rmg-about-version", text: `v${VERSION}` });

    // ── Description ───────────────────────────────────────────────────────────
    const desc = el("p", {
      className: "rmg-about-desc",
      text: "A fast, private media gallery overlay for Reddit. Works on subreddit and user feeds. Local-only — no API, no login, no tracking.",
    });

    // ── OneMillionLines branding ──────────────────────────────────────────────
    const brandRow = el("div", { className: "rmg-about-brand-row" });
    const brandLabel = el("span", { className: "rmg-about-brand-label", text: "Part of the " });
    const brandLink = document.createElement("a");
    brandLink.textContent = "OneMillionLines";
    brandLink.href = "https://onemillionlines.com";
    brandLink.target = "_blank";
    brandLink.rel = "noopener noreferrer";
    brandLink.className = "rmg-about-brand-link";
    const brandSuffix = el("span", { className: "rmg-about-brand-label", text: " project" });
    brandRow.appendChild(brandLabel);
    brandRow.appendChild(brandLink);
    brandRow.appendChild(brandSuffix);

    // ── Footer: open site button + close ─────────────────────────────────────
    const footer = el("div", { className: "rmg-about-footer" });

    const siteBtn = document.createElement("a");
    siteBtn.textContent = "Visit OneMillionLines.com";
    siteBtn.href = "https://onemillionlines.com";
    siteBtn.target = "_blank";
    siteBtn.rel = "noopener noreferrer";
    siteBtn.className = "rmg-btn rmg-about-site-btn";
    siteBtn.appendChild(svgIcon(ICON.external, 14));

    const closeBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost rmg-about-close-btn",
      type: "button",
      text: "Close",
    });
    closeBtn.addEventListener("click", () => this.close());

    footer.appendChild(siteBtn);
    footer.appendChild(closeBtn);

    // ── Assemble ──────────────────────────────────────────────────────────────
    panel.appendChild(logoRow);
    panel.appendChild(versionPill);
    panel.appendChild(desc);
    panel.appendChild(brandRow);
    panel.appendChild(footer);
    this.root.appendChild(panel);

    // Dismiss on backdrop click.
    this.root.addEventListener("click", (e) => {
      if (e.target === this.root) this.close();
    });

    // Keyboard.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    };
    this.root.addEventListener("keydown", onKey as EventListener);
  }

  open(): void {
    this.prevFocus = document.activeElement as HTMLElement | null;
    this.host.appendChild(this.root);
    // Focus the close button for immediate keyboard access.
    const firstFocusable = this.root.querySelector<HTMLElement>("button, a[href]");
    firstFocusable?.focus();
  }

  close(): void {
    this.root.remove();
    this.prevFocus?.focus();
    this.onClose();
  }

  get isOpen(): boolean {
    return this.root.isConnected;
  }

  destroy(): void {
    this.root.remove();
  }
}
