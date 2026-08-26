/**
 * In-memory post store. Deduplicates and merges normalized posts, maintains a
 * stable source order, and notifies subscribers in batches. Stored objects are
 * never mutated in place by UI code — merges always produce new snapshots.
 *
 * All data here is session-only; `clear()` releases everything on overlay close.
 */
import type { MediaAsset, NormalizedPost } from "./types.js";
import { t } from "../shared/i18n.js";

export const DEFAULT_MAX_POSTS = 500;
export const HARD_MAX_POSTS = 1000;

export interface StoreChange {
  /** Keys added in this batch. */
  added: string[];
  /** Keys whose data was merged/updated in this batch. */
  updated: string[];
  total: number;
}

type Subscriber = (change: StoreChange) => void;

export class PostStore {
  private posts = new Map<string, NormalizedPost>();
  private order: string[] = [];
  private subscribers = new Set<Subscriber>();
  private nextSourceIndex = 0;
  private limitReached = false;

  constructor(private maxPosts: number = DEFAULT_MAX_POSTS) {
    this.maxPosts = Math.min(Math.max(1, maxPosts), HARD_MAX_POSTS);
  }

  get size(): number {
    return this.posts.size;
  }

  get isFull(): boolean {
    return this.posts.size >= this.maxPosts;
  }

  get capacity(): number {
    return this.maxPosts;
  }

  /**
   * Add or merge a batch of freshly extracted posts. The incoming sourceIndex is
   * ignored; the store assigns a stable monotonic index on first sight so that
   * gallery order never shifts when Reddit re-renders a node.
   */
  ingest(incoming: NormalizedPost[]): StoreChange {
    const added: string[] = [];
    const updated: string[] = [];

    for (const post of incoming) {
      const existing = this.posts.get(post.key);
      if (existing) {
        const merged = mergePosts(existing, post);
        if (merged !== existing) {
          this.posts.set(post.key, merged);
          updated.push(post.key);
        }
        continue;
      }
      if (this.isFull) {
        this.limitReached = true;
        continue; // Do not discard early items; simply stop accepting new ones.
      }
      const stamped: NormalizedPost = {
        ...post,
        sourceIndex: this.nextSourceIndex++,
      };
      this.posts.set(post.key, stamped);
      this.order.push(post.key);
      added.push(post.key);
    }

    const change: StoreChange = { added, updated, total: this.posts.size };
    if (added.length > 0 || updated.length > 0) this.emit(change);
    return change;
  }

  get(key: string): NormalizedPost | undefined {
    return this.posts.get(key);
  }

  /** Snapshot of all posts in stable source order. */
  all(): NormalizedPost[] {
    const out: NormalizedPost[] = [];
    for (const key of this.order) {
      const post = this.posts.get(key);
      if (post) out.push(post);
    }
    return out;
  }

  subscribe(fn: Subscriber): () => void {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  get hitLimit(): boolean {
    return this.limitReached;
  }

  clear(): void {
    this.posts.clear();
    this.order = [];
    this.nextSourceIndex = 0;
    this.limitReached = false;
    this.subscribers.clear();
  }

  private emit(change: StoreChange): void {
    for (const fn of this.subscribers) {
      try {
        fn(change);
      } catch {
        /* isolate subscriber failures */
      }
    }
  }
}

/**
 * Merge a newly seen version of a post into the existing one. Prefers complete
 * over partial extraction, richer media, and fills missing scalar fields.
 * Returns the original reference unchanged when nothing improved (so callers can
 * skip needless UI updates).
 */
export function mergePosts(
  existing: NormalizedPost,
  incoming: NormalizedPost,
): NormalizedPost {
  let changed = false;
  const next: NormalizedPost = { ...existing };

  // Fill missing scalar metadata.
  const scalarKeys: (keyof NormalizedPost)[] = [
    "title",
    "subreddit",
    "author",
    "score",
    "commentCount",
    "createdAt",
    "canonicalUrl",
    "postId",
  ];
  for (const k of scalarKeys) {
    if ((existing[k] == null || existing[k] === "" || isUntitledPost(existing[k])) && incoming[k] != null) {
      (next as unknown as Record<string, unknown>)[k] = incoming[k];
      changed = true;
    }
  }

  function isUntitledPost(value: unknown): boolean {
    return value === "Untitled post" || value === t("untitledPost");
  }

  // Flags: once true, stay true (media may become flagged after lazy render).
  for (const flag of ["isNsfw", "isSpoiler", "isPromoted"] as const) {
    if (!existing[flag] && incoming[flag]) {
      next[flag] = true;
      changed = true;
    }
  }

  // Media merge.
  const mergedMedia = mergeMedia(existing.media, incoming.media);
  if (mergedMedia.changed) {
    next.media = mergedMedia.media;
    changed = true;
  }

  // Prefer complete extraction over partial.
  if (
    existing.extractionCompleteness === "partial" &&
    incoming.extractionCompleteness === "complete"
  ) {
    next.extractionCompleteness = "complete";
    changed = true;
  }

  return changed ? next : existing;
}

function mergeMedia(
  existing: MediaAsset[],
  incoming: MediaAsset[],
): { media: MediaAsset[]; changed: boolean } {
  if (incoming.length === 0) return { media: existing, changed: false };
  if (existing.length === 0) return { media: incoming, changed: true };

  // Prefer a richer gallery (more slides) or an upgrade from link/thumbnail to
  // a real image/video.
  const existingScore = mediaRichness(existing);
  const incomingScore = mediaRichness(incoming);
  if (incomingScore > existingScore) {
    return { media: incoming, changed: true };
  }

  // Merge distinct gallery slides in stable order when both are galleries.
  const exGallery = existing.find((m) => m.kind === "gallery");
  const inGallery = incoming.find((m) => m.kind === "gallery");
  if (exGallery?.items && inGallery?.items) {
    const seen = new Set(exGallery.items.map((s) => s.url));
    const extra = inGallery.items.filter((s) => s.url && !seen.has(s.url));
    if (extra.length > 0) {
      const mergedGallery: MediaAsset = {
        ...exGallery,
        items: [...exGallery.items, ...extra],
      };
      const media = existing.map((m) => (m === exGallery ? mergedGallery : m));
      return { media, changed: true };
    }
  }

  return { media: existing, changed: false };
}

/** Heuristic richness score used to decide which media set to keep. */
function mediaRichness(media: MediaAsset[]): number {
  let score = 0;
  for (const m of media) {
    switch (m.kind) {
      case "gallery":
        score += 10 + (m.items?.length ?? 0);
        break;
      case "image":
      case "animated-image":
        score += 5;
        break;
      case "reddit-video":
        score += m.playable ? 6 : 3;
        break;
      case "external-video":
        score += 2;
        break;
      case "external-link":
        score += 1;
        break;
      default:
        score += 0;
    }
  }
  return score;
}
