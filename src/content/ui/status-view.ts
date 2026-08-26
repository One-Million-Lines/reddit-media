/**
 * Status / empty / error views. Each state has a short, actionable message and,
 * where recoverable, a clear next action.
 */
import { el, clear, svgIcon } from "../shared/dom.js";
import { t } from "../shared/i18n.js";
import { ICON } from "./icons.js";

export type StatusKind =
  | "loading"
  | "scanning"
  | "no-media"
  | "unsupported"
  | "restricted"
  | "load-failed"
  | "cap-reached"
  | "end-of-feed";

export interface StatusAction {
  label: string;
  onClick: () => void;
}

const COPY: Record<StatusKind, { titleKey: string; bodyKey: string }> = {
  loading: { titleKey: "statusLoadingTitle", bodyKey: "statusLoadingBody" },
  scanning: { titleKey: "statusScanningTitle", bodyKey: "statusScanningBody" },
  "no-media": {
    titleKey: "statusNoMediaTitle",
    bodyKey: "statusNoMediaBody",
  },
  unsupported: {
    titleKey: "statusUnsupportedTitle",
    bodyKey: "statusUnsupportedBody",
  },
  restricted: {
    titleKey: "statusRestrictedTitle",
    bodyKey: "statusRestrictedBody",
  },
  "load-failed": {
    titleKey: "statusLoadFailedTitle",
    bodyKey: "statusLoadFailedBody",
  },
  "cap-reached": {
    titleKey: "statusCapReachedTitle",
    bodyKey: "statusCapReachedBody",
  },
  "end-of-feed": {
    titleKey: "statusEndOfFeedTitle",
    bodyKey: "statusEndOfFeedBody",
  },
};

export function renderStatus(
  container: HTMLElement,
  kind: StatusKind,
  action?: StatusAction,
): void {
  clear(container);
  const wrap = el("div", { className: "rmg-status", role: "status" });
  if (kind === "loading" || kind === "scanning") {
    wrap.appendChild(el("div", { className: "rmg-spinner" }));
  }
  const copy = COPY[kind];
  wrap.appendChild(el("h2", { text: t(copy.titleKey) }));
  wrap.appendChild(el("p", { text: t(copy.bodyKey) }));
  if (action) {
    const btn = el("button", { className: "rmg-btn", text: action.label });
    btn.addEventListener("click", action.onClick);
    wrap.appendChild(btn);
  }
  container.appendChild(wrap);
}

export function renderFooterStatus(
  text: string,
  spinning: boolean,
  action?: StatusAction,
): HTMLElement {
  const footer = el("div", { className: "rmg-footer", role: "status" });
  if (spinning) {
    footer.appendChild(el("span", { className: "rmg-spinner" }));
    footer.appendChild(document.createTextNode(" "));
  }
  footer.appendChild(document.createTextNode(text));
  if (action) {
    footer.appendChild(document.createElement("br"));
    const btn = el("button", { className: "rmg-btn rmg-btn-ghost", text: action.label });
    btn.style.marginTop = "10px";
    btn.appendChild(svgIcon(ICON.reset, 16));
    btn.addEventListener("click", action.onClick);
    footer.appendChild(btn);
  }
  return footer;
}
