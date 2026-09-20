/**
 * Media card. Renders one post as a masonry tile. Images load lazily as <img>.
 * Playable video assets (reddit-hosted or blob URLs) autoplay muted directly in
 * the card thumbnail — same feel as animated GIFs. Non-playable video shows the
 * poster + play badge and opens the lightbox.
 */
import type { MediaAsset, NormalizedPost } from "../feed/types.js";
import { el, svgIcon, clear } from "../shared/dom.js";
import { t } from "../shared/i18n.js";
import { ICON } from "./icons.js";

export type FeedKind = "subreddit" | "user" | "other";

export interface MediaCardCallbacks {
  onOpen: (key: string) => void;
  onOpenPost: (permalink: string) => void;
}

interface DisplayMedia {
  thumbUrl?: string;
  kind: MediaAsset["kind"];
  count?: number;
  isVideo: boolean;
  width?: number;
  height?: number;
}

function pickDisplay(post: NormalizedPost): DisplayMedia {
  const primary = post.media[0];
  if (!primary) return { kind: "unsupported", isVideo: false };
  if (primary.kind === "gallery") {
    const first = primary.items?.[0];
    return {
      kind: "gallery",
      isVideo: false,
      ...(first?.url ? { thumbUrl: first.url } : {}),
      count: primary.items?.length ?? 0,
      ...(first?.width ? { width: first.width } : {}),
      ...(first?.height ? { height: first.height } : {}),
    };
  }
  const isVideo = primary.kind === "reddit-video" || primary.kind === "external-video";
  const thumb = primary.thumbnailUrl ?? primary.posterUrl ?? (isVideo ? undefined : primary.url);
  return {
    kind: primary.kind,
    isVideo,
    ...(thumb ? { thumbUrl: thumb } : {}),
    ...(primary.width ? { width: primary.width } : {}),
    ...(primary.height ? { height: primary.height } : {}),
  };
}

function kindBadge(kind: MediaAsset["kind"], count?: number): HTMLElement | null {
  switch (kind) {
    case "gallery": {
      const b = el("span", { className: "rmg-badge" });
      b.appendChild(svgIcon(ICON.gallery, 14));
      b.appendChild(document.createTextNode(count ? String(count) : t("galleryBadge")));
      return b;
    }
    case "reddit-video":
    case "external-video": {
      const b = el("span", { className: "rmg-badge" });
      b.appendChild(svgIcon(ICON.video, 14));
      return b;
    }
    case "animated-image": {
      return el("span", { className: "rmg-badge", text: "GIF" });
    }
    case "external-link": {
      const b = el("span", { className: "rmg-badge" });
      b.appendChild(svgIcon(ICON.external, 14));
      return b;
    }
    default:
      return null;
  }
}

export class MediaCard {
  readonly element: HTMLButtonElement;
  private thumbBox: HTMLElement;
  private captionBox: HTMLElement;
  private img: HTMLImageElement | null = null;
  private loaded = false;
  private post: NormalizedPost;

  constructor(
    post: NormalizedPost,
    private readonly cb: MediaCardCallbacks,
    private feedKind: FeedKind = "other",
  ) {
    this.post = post;
    this.element = el("button", {
      className: "rmg-card",
      type: "button",
      ariaLabel: t("openMediaAria", post.title),
    }) as HTMLButtonElement;
    this.element.dataset.key = post.key;

    this.thumbBox = el("div", { className: "rmg-thumb rmg-skeleton" });
    this.captionBox = el("div", { className: "rmg-caption" });
    this.element.appendChild(this.thumbBox);
    this.element.appendChild(this.captionBox);

    this.renderCaption();

    this.element.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      // Source links and open-post button handle their own navigation.
      if (target.closest(".rmg-openpost") || target.closest(".rmg-source-link")) return;
      this.cb.onOpen(this.post.key);
    });
  }

  get key(): string {
    return this.post.key;
  }

  /** Called by the grid when the card enters the viewport. */
  load(): void {
    if (this.loaded) return;
    this.loaded = true;
    const primary = this.post.media[0];
    const display = pickDisplay(this.post);

    if (display.width && display.height) {
      this.thumbBox.style.aspectRatio = `${display.width} / ${display.height}`;
    }

    // Playable video: autoplay inline like an animated image.
    if (primary?.kind === "reddit-video" && primary.playable && primary.url) {
      this.renderVideoThumb(
        primary.url,
        primary.posterUrl ?? primary.thumbnailUrl ?? display.thumbUrl,
      );
    } else if (display.thumbUrl) {
      const img = el("img") as HTMLImageElement;
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = this.post.title;
      img.addEventListener("load", () => {
        this.thumbBox.classList.remove("rmg-skeleton");
      });
      img.addEventListener("error", () => {
        this.thumbBox.classList.remove("rmg-skeleton");
        this.showBrokenMedia();
      });
      img.src = display.thumbUrl;
      this.img = img;
      this.thumbBox.appendChild(img);
    } else if (display.isVideo) {
      // Video with no poster: minimal play hint.
      this.thumbBox.classList.remove("rmg-skeleton");
      this.thumbBox.style.aspectRatio = this.thumbBox.style.aspectRatio || "16 / 9";
      const ph = el("div", { className: "rmg-playhint" });
      ph.appendChild(svgIcon(ICON.play, 40));
      this.thumbBox.appendChild(ph);
    } else {
      this.showBrokenMedia();
    }

    const badge = kindBadge(display.kind, display.count);
    if (badge) this.thumbBox.appendChild(badge);

    // Play badge only for non-playable videos (playable ones show the video itself).
    if (display.isVideo && display.thumbUrl && !(primary?.kind === "reddit-video" && primary.playable)) {
      const play = el("span", { className: "rmg-badge rmg-badge-right" });
      play.appendChild(svgIcon(ICON.play, 14));
      this.thumbBox.appendChild(play);
    }

    this.addOpenPostButton();
  }

  /**
   * Render an autoplay muted looping video in the card thumbnail. If the video
   * fails to load (e.g. a blob URL from a different origin that the browser
   * blocks), falls back to the poster image transparently.
   */
  private renderVideoThumb(url: string, poster?: string): void {
    // Set default aspect ratio before the video reveals its dimensions.
    if (!this.thumbBox.style.aspectRatio) {
      this.thumbBox.style.aspectRatio = "16 / 9";
    }
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    try {
      video.disablePictureInPicture = true;
    } catch {
      /* not supported on all browsers */
    }
    if (poster) video.poster = poster;

    video.addEventListener("loadeddata", () => {
      this.thumbBox.classList.remove("rmg-skeleton");
      // Let the video's natural aspect ratio take over once loaded.
      if (video.videoWidth && video.videoHeight) {
        this.thumbBox.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
      }
    });
    video.addEventListener("error", () => {
      // Blob URL origin mismatch or missing source — fall back to poster image.
      video.remove();
      this.thumbBox.classList.remove("rmg-skeleton");
      if (poster) {
        const img = el("img") as HTMLImageElement;
        img.loading = "lazy";
        img.alt = this.post.title;
        img.addEventListener("load", () => this.thumbBox.classList.remove("rmg-skeleton"));
        img.src = poster;
        this.thumbBox.insertBefore(img, this.thumbBox.firstChild);
      } else {
        this.showBrokenMedia();
      }
    });

    video.src = url;
    this.thumbBox.appendChild(video);
  }

  private showBrokenMedia(): void {
    clear(this.thumbBox);
    this.thumbBox.classList.remove("rmg-skeleton");
    this.thumbBox.style.aspectRatio = "4 / 3";
    const box = el("div", { className: "rmg-playhint" });
    box.appendChild(svgIcon(ICON.external, 28));
    box.appendChild(el("span", { text: t("openPost") }));
    this.thumbBox.appendChild(box);
  }

  private addOpenPostButton(): void {
    const btn = el("button", {
      className: "rmg-openpost",
      type: "button",
      text: t("openPost"),
      ariaLabel: t("openRedditPostNewTabAria"),
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.cb.onOpenPost(this.post.permalink);
    });
    this.thumbBox.appendChild(btn);
  }

  private renderCaption(): void {
    clear(this.captionBox);
    this.captionBox.appendChild(
      el("div", { className: "rmg-caption-title", text: this.post.title }),
    );
    const meta = el("div", { className: "rmg-caption-meta" });

    // Cross-context source link: show the "other" dimension as a clickable link.
    // In a subreddit gallery → link to the author's profile.
    // In a user gallery → link to the subreddit.
    // Otherwise → show both.
    if (this.feedKind === "subreddit" && this.post.author) {
      meta.appendChild(
        this.makeSourceLink(
          `u/${this.post.author}`,
          `https://www.reddit.com/user/${this.post.author}/`,
        ),
      );
    } else if (this.feedKind === "user" && this.post.subreddit) {
      meta.appendChild(
        this.makeSourceLink(
          `r/${this.post.subreddit}`,
          `https://www.reddit.com/r/${this.post.subreddit}/`,
        ),
      );
    } else {
      if (this.post.subreddit) {
        meta.appendChild(
          this.makeSourceLink(
            `r/${this.post.subreddit}`,
            `https://www.reddit.com/r/${this.post.subreddit}/`,
          ),
        );
      }
      if (this.post.author) {
        meta.appendChild(
          this.makeSourceLink(
            `u/${this.post.author}`,
            `https://www.reddit.com/user/${this.post.author}/`,
          ),
        );
      }
    }

    if (typeof this.post.score === "number") {
      meta.appendChild(el("span", { text: `▲ ${formatCount(this.post.score)}` }));
    }
    if (typeof this.post.commentCount === "number") {
      meta.appendChild(el("span", { text: `💬 ${formatCount(this.post.commentCount)}` }));
    }
    if (meta.childElementCount > 0) this.captionBox.appendChild(meta);
  }

  /**
   * A clickable source link (author/subreddit). Using <a> inside the <button>
   * card is non-standard HTML but works in all browsers; we stop propagation so
   * the card's own click handler (lightbox) is not triggered.
   */
  private makeSourceLink(label: string, href: string): HTMLAnchorElement {
    const a = document.createElement("a");
    a.textContent = label;
    // Append the auto-open parameter so the gallery activates when this link
    // is followed in a new tab.
    a.href = `${href}?view=redditgallery`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "rmg-source-link";
    a.setAttribute("title", t("openSourceInNewTab", label));
    a.addEventListener("click", (e) => {
      // Stop the button's click handler from also firing (would open lightbox).
      e.stopPropagation();
    });
    return a;
  }

  /** Re-render when merged data arrives (richer media / filled metadata). */
  update(post: NormalizedPost): void {
    this.post = post;
    this.element.setAttribute("aria-label", t("openMediaAria", post.title));
    this.renderCaption();
  }

  /** Update the feed context so the caption shows the right cross-reference. */
  updateFeedKind(kind: FeedKind): void {
    if (this.feedKind === kind) return;
    this.feedKind = kind;
    this.renderCaption();
  }
}

function formatCount(n: number): string {
  if (n < 1000) return String(n);
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: n < 10_000 ? 1 : 0,
  }).format(n);
}
