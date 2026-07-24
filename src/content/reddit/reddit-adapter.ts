/**
 * High-level Reddit adapter. Wraps feed discovery, candidate identification, and
 * post normalization behind a small surface used by the feed observer.
 */
import {
  POST_ELEMENT_SELECTORS,
  NON_POST_HINTS,
  PROMOTED_HINTS,
  PERMALINK_RE,
  PROFILE_PERMALINK_RE,
} from "./selectors.js";
import { locateFeed, type FeedLocation } from "./feed-locator.js";
import { normalizePost, type PostContext } from "./post-extractor.js";
import type { NormalizedPost } from "../feed/types.js";

export interface AdapterOptions {
  /** Include promoted posts (default false). */
  includePromoted?: boolean;
}

export class RedditAdapter {
  constructor(private readonly options: AdapterOptions = {}) {}

  locateFeed(doc: Document = document): FeedLocation | null {
    return locateFeed(doc);
  }

  /** Find all post candidate elements inside a subtree, in DOM order. */
  findCandidates(root: ParentNode): Element[] {
    for (const sel of POST_ELEMENT_SELECTORS) {
      const found = [...root.querySelectorAll(sel)];
      if (found.length > 0) {
        return found.filter((el) => this.isCandidate(el));
      }
    }
    // Structural fallback via comments anchors.
    const seen = new Set<string>();
    const out: Element[] = [];
    for (const a of root.querySelectorAll('a[href*="/comments/"]')) {
      const href = a.getAttribute("href") ?? "";
      const m = PERMALINK_RE.exec(href) || PROFILE_PERMALINK_RE.exec(href);
      if (!m) continue;
      const id = m[2] ?? m[1] ?? "";
      if (seen.has(id)) continue;
      const container = a.closest("article, li, div[data-testid], div[data-click-id]");
      if (container && this.isCandidate(container)) {
        seen.add(id);
        out.push(container);
      }
    }
    return out;
  }

  /** Reject comments, recommendations, and (by default) promoted content. */
  isCandidate(el: Element): boolean {
    for (const hint of NON_POST_HINTS) {
      if (el.matches(hint) || el.closest(hint)) return false;
    }
    if (!this.options.includePromoted) {
      for (const hint of PROMOTED_HINTS) {
        if (el.matches(hint) || el.querySelector(hint)) return false;
      }
      const promoted = el.getAttribute("promoted");
      if (promoted === "true" || promoted === "") return false;
    }
    // Must contain a comments permalink somewhere.
    const attr = el.getAttribute("permalink");
    if (attr && (PERMALINK_RE.test(attr) || PROFILE_PERMALINK_RE.test(attr))) {
      return true;
    }
    return !!el.querySelector('a[href*="/comments/"]');
  }

  /** Normalize a single candidate element. */
  normalize(el: Element, sourceIndex: number, base: string): NormalizedPost | null {
    const ctx: PostContext = { base, sourceIndex, now: Date.now() };
    return normalizePost(el, ctx);
  }
}
