/**
 * About panel. A small centered modal inside the overlay showing the extension
 * name, version, a brief description, and a link to the OneMillionLines project.
 * The link opens in a new tab via user action. All text is static and safe.
 */
import { clear, el, svgIcon } from "../shared/dom.js";
import { ICON } from "./icons.js";
import { APP_VERSION } from "../../version.js";

const FEEDBACK_API_URL = "https://api.onemillionlines.com/api/extension-feedback";
type FeedbackType = "bug" | "suggestion" | "praise" | "other";

export class AboutPanel {
  private root: HTMLElement;
  private panel: HTMLElement;
  private focusTrap: (() => void) | null = null;
  private prevFocus: HTMLElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly onClose: () => void,
  ) {
    this.root = el("div", { className: "rmg-about-overlay" });
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "About Media Gallery Viewer (for Reddit)");

    this.panel = el("div", { className: "rmg-about-panel" });
    this.root.appendChild(this.panel);
    this.renderAbout();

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

  private renderAbout(): void {
    clear(this.panel);

    const logoRow = el("div", { className: "rmg-about-logo-row" });
    const dot = el("span", { className: "rmg-about-dot" });
    const name = el("span", { className: "rmg-about-name", text: "Media Gallery Viewer (for Reddit)" });
    logoRow.appendChild(dot);
    logoRow.appendChild(name);

    const versionPill = el("span", { className: "rmg-about-version", text: `v${APP_VERSION}` });
    const desc = el("p", {
      className: "rmg-about-desc",
      text: "A fast, private media gallery overlay for Reddit. Works on subreddit and user feeds. Local-only — no API, no login, no tracking.",
    });
    const openSource = el("p", {
      className: "rmg-about-desc",
      text: "Free and open source. Browse the code, report issues, or contribute on GitHub.",
    });
    const brandRow = el("div", { className: "rmg-about-brand-row" });
    const brandLabel = el("span", { className: "rmg-about-brand-label", text: "Part of the " });
    const brandLink = document.createElement("a");
    brandLink.textContent = "OneMillionLines";
    brandLink.href = "https://onemillionlines.com";
    brandLink.target = "_blank";
    brandLink.rel = "noopener noreferrer";
    brandLink.className = "rmg-about-brand-link";
    const brandSuffix = el("span", {
      className: "rmg-about-brand-label",
      text: " project — try all our free, open-source tools.",
    });
    brandRow.appendChild(brandLabel);
    brandRow.appendChild(brandLink);
    brandRow.appendChild(brandSuffix);

    const footer = el("div", { className: "rmg-about-footer" });

    const githubBtn = document.createElement("a");
    githubBtn.textContent = "GitHub";
    githubBtn.href = "https://github.com/One-Million-Lines";
    githubBtn.target = "_blank";
    githubBtn.rel = "noopener noreferrer";
    githubBtn.className = "rmg-btn rmg-btn-ghost rmg-about-github-btn";
    githubBtn.prepend(svgIcon(ICON.github, 14));

    const siteBtn = document.createElement("a");
    siteBtn.textContent = "Visit OneMillionLines.com";
    siteBtn.href = "https://onemillionlines.com";
    siteBtn.target = "_blank";
    siteBtn.rel = "noopener noreferrer";
    siteBtn.className = "rmg-btn rmg-about-site-btn";
    siteBtn.appendChild(svgIcon(ICON.external, 14));

    const feedbackBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost rmg-about-feedback-btn",
      type: "button",
      text: "Feedback",
    });
    feedbackBtn.addEventListener("click", () => this.renderFeedback());

    const closeBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost rmg-about-close-btn",
      type: "button",
      text: "Close",
    });
    closeBtn.addEventListener("click", () => this.close());

    footer.appendChild(githubBtn);
    footer.appendChild(siteBtn);
    footer.appendChild(feedbackBtn);
    footer.appendChild(closeBtn);

    this.panel.appendChild(logoRow);
    this.panel.appendChild(versionPill);
    this.panel.appendChild(desc);
    this.panel.appendChild(openSource);
    this.panel.appendChild(brandRow);
    this.panel.appendChild(footer);
  }

  private renderFeedback(state?: {
    type?: FeedbackType;
    description?: string;
    honeypot?: string;
    error?: string;
    submitting?: boolean;
    success?: boolean;
  }): void {
    const next: {
      type: FeedbackType;
      description: string;
      honeypot: string;
      error: string;
      submitting: boolean;
      success: boolean;
    } = {
      type: "bug" as FeedbackType,
      description: "",
      honeypot: "",
      error: "",
      submitting: false,
      success: false,
      ...state,
    };

    clear(this.panel);

    const title = el("div", { className: "rmg-about-logo-row" });
    title.appendChild(el("span", { className: "rmg-about-dot" }));
    title.appendChild(el("span", { className: "rmg-about-name", text: "Send feedback" }));
    this.panel.appendChild(title);
    this.panel.appendChild(
      el("p", {
        className: "rmg-about-desc",
        text: next.success
          ? "Thanks — your feedback was sent."
          : "Tell us what is working, what is broken, or what you would like to see next.",
      }),
    );

    if (!next.success) {
      const typeField = el("label", { className: "rmg-feedback-field" });
      typeField.appendChild(el("span", { className: "rmg-feedback-label", text: "Feedback type" }));
      const typeSelect = document.createElement("select");
      typeSelect.className = "rmg-feedback-input";
      const typeOptions: Array<[FeedbackType, string]> = [
        ["bug", "Bug report"],
        ["suggestion", "Suggestion"],
        ["praise", "Praise"],
        ["other", "Other"],
      ];
      typeOptions.forEach(([value, text]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        if (next.type === value) option.selected = true;
        typeSelect.appendChild(option);
      });
      typeField.appendChild(typeSelect);

      const descField = el("label", { className: "rmg-feedback-field" });
      descField.appendChild(el("span", { className: "rmg-feedback-label", text: "Description" }));
      const descriptionInput = document.createElement("textarea");
      descriptionInput.className = "rmg-feedback-input rmg-feedback-textarea";
      descriptionInput.placeholder = "Describe your feedback…";
      descriptionInput.maxLength = 2000;
      descriptionInput.value = next.description;
      descField.appendChild(descriptionInput);

      const honeypotField = el("label", { className: "rmg-feedback-hidden" }, { "aria-hidden": "true" });
      honeypotField.appendChild(el("span", { text: "Leave this empty" }));
      const honeypotInput = document.createElement("input");
      honeypotInput.type = "text";
      honeypotInput.autocomplete = "off";
      honeypotInput.tabIndex = -1;
      honeypotInput.value = next.honeypot;
      honeypotField.appendChild(honeypotInput);

      this.panel.appendChild(typeField);
      this.panel.appendChild(descField);
      this.panel.appendChild(honeypotField);

      if (next.error) {
        this.panel.appendChild(el("p", { className: "rmg-feedback-status rmg-feedback-status-error", text: next.error }));
      }

      const actions = el("div", { className: "rmg-feedback-actions" });
      const cancelBtn = el("button", {
        className: "rmg-btn rmg-btn-ghost",
        type: "button",
        text: "Cancel",
      });
      cancelBtn.disabled = next.submitting;
      cancelBtn.addEventListener("click", () => this.renderAbout());

      const submitBtn = el("button", {
        className: "rmg-btn",
        type: "button",
        text: next.submitting ? "Sending…" : "Send feedback",
      });
      submitBtn.disabled = next.submitting;
      submitBtn.addEventListener("click", async () => {
        const type = typeSelect.value as FeedbackType;
        const description = descriptionInput.value;
        const descriptionTrimmed = description.trim();
        const honeypot = honeypotInput.value;
        if (!descriptionTrimmed) {
          this.renderFeedback({
            type,
            description,
            honeypot,
            error: "Please describe your feedback.",
          });
          return;
        }

        this.renderFeedback({ type, description, honeypot, submitting: true });
        try {
          const response = await fetch(FEEDBACK_API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              extension: "reddit-media-gallery",
              version: APP_VERSION,
              type,
              description: descriptionTrimmed,
              honeypot,
              timestamp: new Date().toISOString(),
            }),
          });
          if (!response.ok) throw new Error("Request failed");
          this.renderFeedback({ success: true });
        } catch {
          this.renderFeedback({
            type,
            description,
            honeypot,
            error: "Could not send feedback. Please try again.",
          });
        }
      });

      actions.appendChild(cancelBtn);
      actions.appendChild(submitBtn);
      this.panel.appendChild(actions);
      return;
    }

    const actions = el("div", { className: "rmg-feedback-actions" });
    const backBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost",
      type: "button",
      text: "Back",
    });
    backBtn.addEventListener("click", () => this.renderAbout());
    const closeBtn = el("button", { className: "rmg-btn", type: "button", text: "Close" });
    closeBtn.addEventListener("click", () => this.close());
    actions.appendChild(backBtn);
    actions.appendChild(closeBtn);
    this.panel.appendChild(actions);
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
