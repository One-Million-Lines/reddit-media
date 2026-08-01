/**
 * Feed observer. Performs the initial chunked scan and watches the feed root for
 * added/changed post nodes, capturing normalized data immediately so it survives
 * Reddit's DOM virtualization. Mutation handling is batched to protect the main
 * thread and never rescans the whole document.
 */
import type { RedditAdapter } from "../reddit/reddit-adapter.js";
import type { PostStore } from "./post-store.js";
import type { NormalizedPost } from "./types.js";
import type { CleanupRegistry } from "../shared/cleanup.js";
import { log } from "../shared/logging.js";

const SCAN_CHUNK_SIZE = 12; // keeps each scan slice well under ~50ms
const MUTATION_DEBOUNCE_MS = 120;

export interface FeedObserverEvents {
  onScanComplete?: () => void;
}

export class FeedObserver {
  private observer: MutationObserver | null = null;
  private knownElements = new WeakMap<Element, string>();
  private pendingAdded = new Set<Element>();
  private pendingChanged = new Set<Element>();
  private flushHandle: number | null = null;
  private root: Element | null = null;
  private stopped = false;

  constructor(
    private readonly adapter: RedditAdapter,
    private readonly store: PostStore,
    private readonly cleanup: CleanupRegistry,
    private readonly base: string,
    private readonly events: FeedObserverEvents = {},
  ) {}

  /** Begin observing a feed root: initial scan followed by mutation observation. */
  start(root: Element): void {
    this.root = root;
    this.observe(root);
    this.initialScan(root);
  }

  private observe(root: Element): void {
    this.observer = new MutationObserver((mutations) => {
      if (this.stopped) return;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            this.pendingAdded.add(node as Element);
          }
        }
        // Attribute/child changes on an existing post => lazy media may have loaded.
        if (m.type === "attributes" || m.type === "childList") {
          const target = m.target as Element;
          if (target.nodeType === Node.ELEMENT_NODE) {
            const post = this.closestKnown(target);
            if (post) this.pendingChanged.add(post);
          }
        }
      }
      this.scheduleFlush();
    });
    this.observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "srcset", "poster", "href", "content-href", "packaged-media-json", "preview", "html"],
    });
    this.cleanup.addObserver(this.observer);
  }

  private closestKnown(el: Element): Element | null {
    let cur: Element | null = el;
    while (cur && cur !== this.root) {
      if (this.knownElements.has(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  /** Chunked initial scan so first paint is not blocked. */
  private initialScan(root: Element): void {
    const candidates = this.adapter.findCandidates(root);
    let index = 0;

    const processChunk = () => {
      if (this.stopped) return;
      const slice = candidates.slice(index, index + SCAN_CHUNK_SIZE);
      index += SCAN_CHUNK_SIZE;
      const batch = this.normalizeAll(slice);
      if (batch.length) this.store.ingest(batch);

      if (index < candidates.length) {
        const id = requestAnimationFrame(processChunk);
        this.cleanup.add(() => cancelAnimationFrame(id));
      } else {
        this.events.onScanComplete?.();
      }
    };
    processChunk();
  }

  private scheduleFlush(): void {
    if (this.flushHandle != null) return;
    const handle = window.setTimeout(() => {
      this.flushHandle = null;
      this.flushPending();
    }, MUTATION_DEBOUNCE_MS);
    this.flushHandle = handle;
    this.cleanup.add(() => clearTimeout(handle));
  }

  private flushPending(): void {
    if (this.stopped) return;
    const addedElements: Element[] = [];
    for (const el of this.pendingAdded) {
      // Expand each added subtree into any candidate posts it contains.
      for (const c of this.adapter.findCandidates(el)) addedElements.push(c);
      if (this.adapter.isCandidate(el)) addedElements.push(el);
    }
    this.pendingAdded.clear();

    const changedElements = [...this.pendingChanged];
    this.pendingChanged.clear();

    const batch: NormalizedPost[] = [
      ...this.normalizeAll(addedElements),
      ...this.normalizeAll(changedElements),
    ];
    if (batch.length) this.store.ingest(batch);
  }

  private normalizeAll(elements: Element[]): NormalizedPost[] {
    const out: NormalizedPost[] = [];
    const seenThisBatch = new Set<string>();
    for (const el of elements) {
      const post = this.adapter.normalize(el, 0, this.base);
      if (!post) continue;
      if (seenThisBatch.has(post.key)) continue;
      seenThisBatch.add(post.key);
      this.knownElements.set(el, post.key);
      out.push(post);
    }
    return out;
  }

  /** Force a re-scan of the current root (used sparingly, e.g. after route swap). */
  rescan(): void {
    if (this.root && !this.stopped) this.initialScan(this.root);
  }

  stop(): void {
    this.stopped = true;
    this.observer?.disconnect();
    this.observer = null;
    if (this.flushHandle != null) {
      clearTimeout(this.flushHandle);
      this.flushHandle = null;
    }
    this.pendingAdded.clear();
    this.pendingChanged.clear();
    log.debug("feed observer stopped");
  }
}
