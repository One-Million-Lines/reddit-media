/**
 * Status / empty / error views. Each state has a short, actionable message and,
 * where recoverable, a clear next action.
 */
import { el, clear, svgIcon } from "../shared/dom.js";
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

const COPY: Record<StatusKind, { title: string; body: string }> = {
  loading: { title: "Loading Reddit feed…", body: "Waiting for posts to render." },
  scanning: { title: "Collecting media…", body: "Scanning the current feed." },
  "no-media": {
    title: "No media here yet",
    body: "The loaded posts don't contain images or video. Scroll or load more.",
  },
  unsupported: {
    title: "Unsupported page",
    body: "Open a subreddit or a user profile feed on www.reddit.com, then try again.",
  },
  restricted: {
    title: "Content unavailable",
    body: "This feed may require login, be private, quarantined, or age-gated. Reddit did not render it.",
  },
  "load-failed": {
    title: "Reddit did not load more posts",
    body: "The native feed didn't return new posts. You can retry.",
  },
  "cap-reached": {
    title: "Session limit reached",
    body: "The safety cap for this session has been reached to protect memory.",
  },
  "end-of-feed": {
    title: "You've reached the end",
    body: "No more posts are available in this feed.",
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
  wrap.appendChild(el("h2", { text: copy.title }));
  wrap.appendChild(el("p", { text: copy.body }));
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
