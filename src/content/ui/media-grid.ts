/**
 * Masonry media grid. Owns card lifecycle, filtering, sorting, keyed DOM
 * reconciliation (stable order, element reuse), and viewport-based lazy loading.
 */
import type { NormalizedPost } from "../feed/types.js";
import { hasImage, hasVideo, hasDisplayableMedia } from "../feed/types.js";
import type { MediaFilter, SortMode } from "../settings/settings-schema.js";
import { MediaCard, type FeedKind, type MediaCardCallbacks } from "./media-card.js";
import { el } from "../shared/dom.js";
import type { CleanupRegistry } from "../shared/cleanup.js";

export class MediaGrid {
  readonly element: HTMLElement;
  private cards = new Map<string, MediaCard>();
  private lazyObserver: IntersectionObserver;
  private visible: NormalizedPost[] = [];
  private filter: MediaFilter = "both";
  private sort: SortMode = "source";
  private feedKind: FeedKind = "other";

  constructor(
    private readonly scrollRoot: HTMLElement,
    private readonly cardCb: MediaCardCallbacks,
    cleanup: CleanupRegistry,
  ) {
    this.element = el("div", { className: "rmg-grid", role: "list" });
    this.lazyObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const key = (entry.target as HTMLElement).dataset.key;
          const card = key ? this.cards.get(key) : undefined;
          if (card) {
            card.load();
            this.lazyObserver.unobserve(entry.target);
          }
        }
      },
      { root: this.scrollRoot, rootMargin: "600px 0px" },
    );
    cleanup.addObserver(this.lazyObserver);
  }

  setFilter(filter: MediaFilter): void {
    this.filter = filter;
  }

  setSort(sort: SortMode): void {
    this.sort = sort;
  }

  setFeedKind(kind: FeedKind): void {
    if (this.feedKind === kind) return;
    this.feedKind = kind;
    // Update captions on all existing cards without re-rendering the whole grid.
    for (const card of this.cards.values()) {
      card.updateFeedKind(kind);
    }
  }

  /** Currently displayed posts, in display order (for the lightbox). */
  get visiblePosts(): NormalizedPost[] {
    return this.visible;
  }

  private matchesFilter(post: NormalizedPost): boolean {
    switch (this.filter) {
      case "images":
        return hasImage(post);
      case "videos":
        return hasVideo(post);
      case "both":
      default:
        return hasDisplayableMedia(post);
    }
  }

  private sortPosts(posts: NormalizedPost[]): NormalizedPost[] {
    const arr = [...posts];
    if (this.sort === "source") {
      arr.sort((a, b) => a.sourceIndex - b.sourceIndex);
    } else if (this.sort === "score") {
      arr.sort((a, b) => rank(b.score) - rank(a.score) || a.sourceIndex - b.sourceIndex);
    } else {
      arr.sort(
        (a, b) => rank(b.commentCount) - rank(a.commentCount) || a.sourceIndex - b.sourceIndex,
      );
    }
    return arr;
  }

  /** Recompute the visible set and reconcile the DOM. Returns visible count. */
  render(allPosts: NormalizedPost[]): number {
    const filtered = allPosts.filter((p) => this.matchesFilter(p));
    this.visible = this.sortPosts(filtered);
    this.reconcile(this.visible);
    return this.visible.length;
  }

  private reconcile(desired: NormalizedPost[]): void {
    const desiredKeys = new Set(desired.map((p) => p.key));

    // Remove cards no longer visible.
    for (const [key, card] of this.cards) {
      if (!desiredKeys.has(key)) {
        this.lazyObserver.unobserve(card.element);
        card.element.remove();
        this.cards.delete(key);
      }
    }

    // Keyed insertion to enforce stable order with element reuse.
    let node: ChildNode | null = this.element.firstChild;
    for (const post of desired) {
      let card = this.cards.get(post.key);
      if (!card) {
        card = new MediaCard(post, this.cardCb, this.feedKind);
        this.cards.set(post.key, card);
        this.lazyObserver.observe(card.element);
      } else {
        card.update(post);
      }
      if (card.element === node) {
        node = node.nextSibling;
      } else {
        this.element.insertBefore(card.element, node);
      }
    }
  }

  clear(): void {
    for (const card of this.cards.values()) {
      this.lazyObserver.unobserve(card.element);
    }
    this.cards.clear();
    this.visible = [];
    while (this.element.firstChild) this.element.removeChild(this.element.firstChild);
  }
}

/** Missing numeric values sort last. */
function rank(value: number | undefined): number {
  return typeof value === "number" ? value : -Infinity;
}
