/**
 * About panel. A small centered modal inside the overlay showing the extension
 * name, version, a brief description, and a link to the OneMillionLines project.
 * The link opens in a new tab via user action. All text is static and safe.
 */
import { clear, el, svgIcon } from "../shared/dom.js";
import { t } from "../shared/i18n.js";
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
    this.root.setAttribute("aria-label", t("aboutDialogAria"));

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
    const name = el("span", { className: "rmg-about-name", text: t("extName") });
    logoRow.appendChild(dot);
    logoRow.appendChild(name);

    const versionPill = el("span", { className: "rmg-about-version", text: `v${APP_VERSION}` });
    const desc = el("p", {
      className: "rmg-about-desc",
      text: t("aboutDescription"),
    });
    const openSource = el("p", {
      className: "rmg-about-desc",
      text: t("aboutOpenSource"),
    });
    const brandRow = el("div", { className: "rmg-about-brand-row" });
    const brandLink = document.createElement("a");
    brandLink.textContent = t("aboutBrandLinkText");
    brandLink.href = "https://onemillionlines.com";
    brandLink.target = "_blank";
    brandLink.rel = "noopener noreferrer";
    brandLink.className = "rmg-about-brand-link";
    brandRow.appendChild(brandLink);

    const footer = el("div", { className: "rmg-about-footer" });

    const githubBtn = document.createElement("a");
    githubBtn.textContent = t("github");
    githubBtn.href = "https://github.com/One-Million-Lines";
    githubBtn.target = "_blank";
    githubBtn.rel = "noopener noreferrer";
    githubBtn.className = "rmg-btn rmg-btn-ghost rmg-about-github-btn";
    githubBtn.prepend(svgIcon(ICON.github, 14));

    const siteBtn = document.createElement("a");
    siteBtn.textContent = t("visitSite");
    siteBtn.href = "https://onemillionlines.com";
    siteBtn.target = "_blank";
    siteBtn.rel = "noopener noreferrer";
    siteBtn.className = "rmg-btn rmg-about-site-btn";
    siteBtn.appendChild(svgIcon(ICON.external, 14));

    const feedbackBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost rmg-about-feedback-btn",
      type: "button",
      text: t("feedback"),
    });
    feedbackBtn.addEventListener("click", () => this.renderFeedback());

    const closeBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost rmg-about-close-btn",
      type: "button",
      text: t("close"),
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
    title.appendChild(el("span", { className: "rmg-about-name", text: t("sendFeedbackTitle") }));
    const feedbackCloseBtn = el("button", {
      className: "rmg-btn rmg-btn-ghost rmg-about-close-btn",
      type: "button",
      text: t("close"),
    });
    feedbackCloseBtn.addEventListener("click", () => this.close());
    title.appendChild(feedbackCloseBtn);
    this.panel.appendChild(title);
    this.panel.appendChild(
      el("p", {
        className: "rmg-about-desc",
        text: next.success
          ? t("feedbackSuccess")
          : t("feedbackPrompt"),
      }),
    );

    if (!next.success) {
      const typeField = el("label", { className: "rmg-feedback-field" });
      typeField.appendChild(el("span", { className: "rmg-feedback-label", text: t("feedbackTypeLabel") }));
      const typeSelect = document.createElement("select");
      typeSelect.className = "rmg-feedback-input";
      const typeOptions: Array<[FeedbackType, string]> = [
        ["bug", t("feedbackTypeBug")],
        ["suggestion", t("feedbackTypeSuggestion")],
        ["praise", t("feedbackTypePraise")],
        ["other", t("feedbackTypeOther")],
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
      descField.appendChild(el("span", { className: "rmg-feedback-label", text: t("feedbackDescriptionLabel") }));
      const descriptionInput = document.createElement("textarea");
      descriptionInput.className = "rmg-feedback-input rmg-feedback-textarea";
      descriptionInput.placeholder = t("feedbackPlaceholder");
      descriptionInput.maxLength = 2000;
      descriptionInput.value = next.description;
      descField.appendChild(descriptionInput);

      const honeypotField = el("label", { className: "rmg-feedback-hidden" }, { "aria-hidden": "true" });
      honeypotField.appendChild(el("span", { text: t("feedbackHoneypotLabel") }));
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
        text: t("cancel"),
      });
      cancelBtn.disabled = next.submitting;
      cancelBtn.addEventListener("click", () => this.close());

      const submitBtn = el("button", {
        className: "rmg-btn",
        type: "button",
        text: next.submitting ? t("sending") : t("sendFeedbackButton"),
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
            error: t("feedbackMissingDescription"),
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
            error: t("feedbackSendError"),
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
      text: t("back"),
    });
    backBtn.addEventListener("click", () => this.renderAbout());
    const closeBtn = el("button", { className: "rmg-btn", type: "button", text: t("close") });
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
