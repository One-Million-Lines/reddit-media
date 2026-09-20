/**
 * Lightbox modal. Full-viewport, keyboard accessible, with image zoom/pan and
 * native video controls. Focus is trapped while open and restored to the
 * originating card on close. Media is released on close/navigate so nothing keeps
 * playing off-screen.
 */
import type { MediaAsset, NormalizedPost } from "../feed/types.js";
import { el, svgIcon, clear } from "../shared/dom.js";
import { t } from "../shared/i18n.js";
import { ICON } from "./icons.js";
import { CleanupRegistry } from "../shared/cleanup.js";
import { clamp } from "../shared/hash.js";

export interface LightboxView {
  postKey: string;
  title: string;
  permalink: string;
  subreddit?: string;
  author?: string;
  asset: MediaAsset;
  gallerySlide?: { index: number; total: number };
}

export interface LightboxOptions {
  muteVideos: boolean;
  reducedMotion: boolean;
  feedKind: "subreddit" | "user" | "other";
  onOpenPost: (permalink: string) => void;
  onClose: (returnFocusKey: string) => void;
  /** Called when the user is within a few slides of the end. Use to pre-load. */
  onNearEnd?: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_STEP = 0.35;

/** Expand an ordered list of posts into a flat, navigable view sequence. */
export function buildViews(posts: NormalizedPost[]): LightboxView[] {
  const views: LightboxView[] = [];
  for (const post of posts) {
    const primary = post.media[0];
    if (!primary) continue;
    const base = {
      postKey: post.key,
      title: post.title,
      permalink: post.permalink,
      subreddit: post.subreddit,
      author: post.author,
    };
    if (primary.kind === "gallery" && primary.items?.length) {
      const total = primary.items.length;
      primary.items.forEach((slide, i) => {
        views.push({ ...base, asset: slide, gallerySlide: { index: i + 1, total } });
      });
    } else {
      views.push({ ...base, asset: primary });
    }
  }
  return views;
}

export class Lightbox {
  private cleanup = new CleanupRegistry();
  private root: HTMLElement;
  private stage: HTMLElement;
  private titleEl: HTMLElement;
  private sourceLinkEl: HTMLElement;
  private counterEl: HTMLElement;
  private views: LightboxView[] = [];
  private index = 0;
  private originKey = "";
  private scale = 1;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private dragStart = { x: 0, y: 0 };
  private activeMedia: HTMLImageElement | HTMLVideoElement | null = null;
  private activeIframe: HTMLIFrameElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly opts: LightboxOptions,
  ) {
    this.root = el("div", { className: "rmg-lightbox", role: "dialog" });
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("mediaViewerAria"));

    const top = el("div", { className: "rmg-lb-top" });
    this.sourceLinkEl = el("div", { className: "rmg-lb-source" });
    this.titleEl = el("div", { className: "rmg-lb-title" });
    const tools = el("div", { className: "rmg-lb-tools" });
    top.appendChild(this.sourceLinkEl);
    top.appendChild(this.titleEl);
    top.appendChild(tools);

    const openPost = el("a", { className: "rmg-lb-openpost", ariaLabel: t("openRedditPostAria") });
    openPost.appendChild(svgIcon(ICON.external, 18));
    openPost.setAttribute("role", "button");
    openPost.tabIndex = 0;
    openPost.addEventListener("click", (e) => {
      e.preventDefault();
      this.opts.onOpenPost(this.current()?.permalink ?? "");
    });
    tools.appendChild(this.makeToolButton(ICON.zoomIn, t("zoomIn"), () => this.zoomBy(ZOOM_STEP)));
    tools.appendChild(this.makeToolButton(ICON.zoomOut, t("zoomOut"), () => this.zoomBy(-ZOOM_STEP)));
    tools.appendChild(this.makeToolButton(ICON.reset, t("resetZoom"), () => this.resetZoom()));
    tools.appendChild(openPost);
    tools.appendChild(this.makeToolButton(ICON.close, t("closeViewer"), () => this.close()));

    this.stage = el("div", { className: "rmg-lb-stage" });

    const prev = el("button", { className: "rmg-lb-nav rmg-lb-prev", type: "button", ariaLabel: t("previous") });
    prev.appendChild(svgIcon(ICON.prev, 24));
    prev.addEventListener("click", () => this.go(-1));
    const next = el("button", { className: "rmg-lb-nav rmg-lb-next", type: "button", ariaLabel: t("next") });
    next.appendChild(svgIcon(ICON.next, 24));
    next.addEventListener("click", () => this.go(1));

    this.counterEl = el("div", { className: "rmg-lb-counter" });

    this.root.appendChild(top);
    this.root.appendChild(prev);
    this.root.appendChild(this.stage);
    this.root.appendChild(next);
    this.root.appendChild(this.counterEl);

    this.wireGlobalHandlers();
  }

  private makeToolButton(path: readonly string[], label: string, onClick: () => void): HTMLButtonElement {
    const b = el("button", { type: "button", ariaLabel: label }) as HTMLButtonElement;
    b.appendChild(svgIcon([...path], 18));
    b.addEventListener("click", onClick);
    return b;
  }

  private wireGlobalHandlers(): void {
    // Click outside stage closes (unless zoomed/dragging).
    this.cleanup.addEventListener(this.root, "click", (e) => {
      if (e.target === this.root && !this.dragging) this.close();
    });
    // Keyboard.
    this.cleanup.addEventListener(document, "keydown", (e) => {
      const ke = e as KeyboardEvent;
      if (this.isTextTarget(ke.target)) return;
      switch (ke.key) {
        case "Escape":
          ke.preventDefault();
          this.close();
          break;
        case "ArrowLeft":
          ke.preventDefault();
          this.go(-1);
          break;
        case "ArrowRight":
          ke.preventDefault();
          this.go(1);
          break;
        case "Tab":
          this.trapFocus(ke);
          break;
      }
    });
    // Wheel zoom on images.
    this.cleanup.addEventListener(
      this.stage,
      "wheel",
      (e) => {
        const we = e as WheelEvent;
        if (!(this.activeMedia instanceof HTMLImageElement)) return;
        we.preventDefault();
        this.zoomBy(we.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
      },
      { passive: false },
    );
    // Pointer pan.
    this.cleanup.addEventListener(this.stage, "pointerdown", (e) => this.onPointerDown(e as PointerEvent));
    this.cleanup.addEventListener(document, "pointermove", (e) => this.onPointerMove(e as PointerEvent));
    this.cleanup.addEventListener(document, "pointerup", () => this.onPointerUp());
  }

  private isTextTarget(target: EventTarget | null): boolean {
    const node = target as HTMLElement | null;
    if (!node) return false;
    const tag = node.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || node.isContentEditable;
  }

  open(views: LightboxView[], startIndex: number, originKey: string): void {
    this.views = views;
    this.index = clamp(startIndex, 0, Math.max(0, views.length - 1));
    this.originKey = originKey;
    this.host.appendChild(this.root);
    this.render();
    // Focus the close-equivalent (last tool) for immediate keyboard control.
    const focusable = this.focusableEls();
    focusable[focusable.length - 1]?.focus();
  }

  private current(): LightboxView | undefined {
    return this.views[this.index];
  }

  private go(delta: number): void {
    if (this.views.length === 0) return;
    const next = this.index + delta;
    if (next < 0 || next >= this.views.length) return;
    this.index = next;
    this.render();
    // Approaching the end — ask the caller to load more.
    const remaining = this.views.length - 1 - this.index;
    if (remaining <= 3) {
      this.opts.onNearEnd?.();
    }
  }

  /**
   * Called by the gallery app when new posts are loaded. Replaces the view list
   * while preserving the current slide position so the user doesn't jump.
   */
  updateViews(views: LightboxView[]): void {
    if (views.length === 0) return;
    this.views = views;
    this.index = Math.min(this.index, this.views.length - 1);
    // Just update the counter — don't re-render the current media.
    this.counterEl.textContent = `${this.index + 1} / ${this.views.length}`;
  }

  private render(): void {
    this.releaseMedia();
    clear(this.stage);
    this.resetZoomState();

    const view = this.current();
    if (!view) return; // guard: empty views (should not happen but never crash)
    const { asset } = view;

    if (asset.kind === "image" || asset.kind === "animated-image" || asset.kind === "gallery") {
      this.renderImage(asset.url ?? asset.thumbnailUrl);
    } else if (asset.kind === "reddit-video" && asset.playable && asset.url) {
      this.renderVideo(asset.url, asset.posterUrl);
    } else if (asset.embedUrl) {
      this.renderEmbed(asset.embedUrl);
    } else {
      this.renderFallback(asset, view.permalink);
    }

    // Title, source link, counter.
    const slideSuffix = view.gallerySlide
      ? ` · ${view.gallerySlide.index}/${view.gallerySlide.total}`
      : "";
    this.titleEl.textContent = view.title + slideSuffix;
    this.counterEl.textContent = `${this.index + 1} / ${this.views.length}`;
    this.renderSourceLink(view);
  }

  private renderSourceLink(view: LightboxView): void {
    // Clear previous link.
    while (this.sourceLinkEl.firstChild) {
      this.sourceLinkEl.removeChild(this.sourceLinkEl.firstChild);
    }
    const { feedKind } = this.opts;
    const links: Array<{ text: string; href: string }> = [];

    if (feedKind === "subreddit" && view.author) {
      links.push({ text: `u/${view.author}`, href: `https://www.reddit.com/user/${view.author}/` });
    } else if (feedKind === "user" && view.subreddit) {
      links.push({ text: `r/${view.subreddit}`, href: `https://www.reddit.com/r/${view.subreddit}/` });
    } else {
      if (view.subreddit) links.push({ text: `r/${view.subreddit}`, href: `https://www.reddit.com/r/${view.subreddit}/` });
      if (view.author) links.push({ text: `u/${view.author}`, href: `https://www.reddit.com/user/${view.author}/` });
    }

    for (const { text, href } of links) {
      const a = document.createElement("a");
      a.textContent = text;
      // Include the auto-open parameter so following this link in a new tab
      // immediately activates the gallery on the target subreddit/profile.
      a.href = `${href}?view=redditgallery`;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "rmg-lb-source-link";
      this.sourceLinkEl.appendChild(a);
    }
  }

  private renderImage(url: string | undefined): void {
    const view = this.current();
    if (!view) return;
    if (!url) return this.renderFallback(view.asset, view.permalink);
    const img = el("img") as HTMLImageElement;
    img.decoding = "async";
    img.alt = view.title;
    img.src = url;
    img.draggable = false;
    this.activeMedia = img;
    this.stage.appendChild(img);
    this.applyTransform();
  }

  private renderEmbed(embedUrl: string): void {
    try {
      const wrap = el("div", { className: "rmg-lb-embed" });
      const iframe = document.createElement("iframe");
      // No sandbox — sandboxing creates a null origin which blocks the embedded
      // site from loading its own CSS/JS (CORS: "from origin 'null'"). The embed
      // is already cross-origin from reddit.com so the browser's Same-Origin
      // Policy already isolates it. Set src last to start navigation only after
      // all attributes are in place.
      iframe.setAttribute("allowfullscreen", "");
      iframe.setAttribute("allow", "autoplay; fullscreen; picture-in-picture");
      iframe.setAttribute("loading", "eager");
      iframe.setAttribute("frameborder", "0");
      iframe.setAttribute("referrerpolicy", "no-referrer-when-downgrade");
      iframe.title = this.current()?.title ?? "";
      iframe.src = embedUrl;
      wrap.appendChild(iframe);
      this.stage.appendChild(wrap);
      this.activeIframe = iframe;
    } catch {
      // CSP or security error — fall back gracefully.
      clear(this.stage);
      const view = this.current();
      if (view) this.renderFallback(view.asset, view.permalink);
    }
  }

  private renderVideo(url: string, poster?: string): void {
    const video = el("video") as HTMLVideoElement;
    video.src = url;
    if (poster) video.poster = poster;
    video.controls = true;
    video.muted = this.opts.muteVideos;
    video.playsInline = true;
    video.autoplay = true;
    this.activeMedia = video;
    this.stage.appendChild(video);
    video.play().catch(() => {
      /* autoplay may be blocked; user can press play */
    });
  }

  private renderFallback(asset: MediaAsset, permalink: string): void {
    const box = el("div", { className: "rmg-status" });
    if (asset.posterUrl || asset.thumbnailUrl) {
      const img = el("img") as HTMLImageElement;
      img.src = (asset.posterUrl ?? asset.thumbnailUrl)!;
      img.alt = this.current()?.title ?? "";
      img.style.maxHeight = "60vh";
      img.style.borderRadius = "10px";
      box.appendChild(img);
    }
    box.appendChild(el("h2", { text: t("playbackNotAvailable") }));
    box.appendChild(
      el("p", {
        text:
          asset.kind === "external-video" || asset.kind === "external-link"
            ? t("externalMediaUnavailable")
            : t("redditMediaUnavailable"),
      }),
    );
    const btn = el("button", { className: "rmg-btn", type: "button", text: t("openPost") });
    btn.appendChild(svgIcon(ICON.external, 16));
    btn.addEventListener("click", () => this.opts.onOpenPost(permalink));
    box.appendChild(btn);
    this.activeMedia = null;
    this.stage.appendChild(box);
  }

  /* ---------- zoom & pan ---------- */
  private zoomBy(delta: number): void {
    if (!(this.activeMedia instanceof HTMLImageElement)) return;
    this.scale = clamp(this.scale + delta, MIN_ZOOM, MAX_ZOOM);
    if (this.scale === MIN_ZOOM) {
      this.panX = 0;
      this.panY = 0;
    }
    this.applyTransform();
  }

  private resetZoom(): void {
    this.resetZoomState();
    this.applyTransform();
  }

  private resetZoomState(): void {
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this.dragging = false;
  }

  private applyTransform(): void {
    if (!(this.activeMedia instanceof HTMLImageElement)) return;
    this.activeMedia.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.scale})`;
    this.activeMedia.classList.toggle("rmg-grabbing", this.scale > 1 && this.dragging);
  }

  private onPointerDown(e: PointerEvent): void {
    if (!(this.activeMedia instanceof HTMLImageElement) || this.scale <= 1) return;
    this.dragging = true;
    this.dragStart = { x: e.clientX - this.panX, y: e.clientY - this.panY };
    this.applyTransform();
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.dragging) return;
    this.panX = e.clientX - this.dragStart.x;
    this.panY = e.clientY - this.dragStart.y;
    this.applyTransform();
  }

  private onPointerUp(): void {
    if (!this.dragging) return;
    this.dragging = false;
    this.applyTransform();
  }

  /* ---------- focus trap ---------- */
  private focusableEls(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>("button, a[href], [tabindex]:not([tabindex='-1'])")].filter(
      (elm) => !elm.hasAttribute("disabled") && elm.offsetParent !== null,
    );
  }

  private trapFocus(e: KeyboardEvent): void {
    const focusable = this.focusableEls();
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const active = this.root.getRootNode() instanceof ShadowRoot
      ? (this.root.getRootNode() as ShadowRoot).activeElement
      : document.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  private releaseMedia(): void {
    if (this.activeMedia instanceof HTMLVideoElement) {
      this.activeMedia.pause();
      this.activeMedia.removeAttribute("src");
      this.activeMedia.load();
    }
    this.activeMedia = null;
    if (this.activeIframe) {
      this.activeIframe.removeAttribute("src");
      this.activeIframe = null;
    }
  }

  get isOpen(): boolean {
    return this.root.isConnected;
  }

  close(): void {
    if (!this.root.isConnected) return;
    this.releaseMedia();
    // Dispose all document/stage listeners so repeated open/close never leaks.
    this.cleanup.dispose();
    this.root.remove();
    this.opts.onClose(this.originKey);
  }

  destroy(): void {
    this.releaseMedia();
    this.cleanup.dispose();
    this.root.remove();
  }
}
