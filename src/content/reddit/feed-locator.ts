/**
 * Feed discovery. Locates the narrowest reliable container that holds repeating
 * post-like elements, using layered structural evidence and a scored fallback
 * rather than a single hard-coded selector.
 */
import {
  FEED_ROOT_SELECTORS,
  POST_ELEMENT_SELECTORS,
  PERMALINK_RE,
} from "./selectors.js";
import { log } from "../shared/logging.js";

export interface FeedLocation {
  root: Element;
  /** How the root was found — useful for diagnostics in dev builds. */
  strategy: string;
}

/** Count immediate-ish post candidates under a root (bounded for performance). */
function countPosts(root: Element): number {
  for (const sel of POST_ELEMENT_SELECTORS) {
    const found = root.querySelectorAll(sel);
    if (found.length >= 2) return found.length;
  }
  // Structural fallback: anchors to comments permalinks.
  let count = 0;
  const anchors = root.querySelectorAll('a[href*="/comments/"]');
  const seen = new Set<string>();
  for (const a of anchors) {
    const href = a.getAttribute("href") ?? "";
    const m = PERMALINK_RE.exec(href);
    if (m && !seen.has(m[2]!)) {
      seen.add(m[2]!);
      count++;
    }
  }
  return count;
}

/**
 * Try the explicit selector list first, then fall back to a scored search that
 * picks the smallest container still holding multiple posts.
 */
export function locateFeed(doc: Document = document): FeedLocation | null {
  // 1. Explicit, most-reliable selectors.
  for (const sel of FEED_ROOT_SELECTORS) {
    const el = doc.querySelector(sel);
    if (el && countPosts(el) >= 1) {
      return { root: el, strategy: `selector:${sel}` };
    }
  }

  // 2. Scored fallback: find the deepest common ancestor of post candidates.
  const posts = collectPostCandidates(doc);
  if (posts.length === 0) return null;

  const ancestor = lowestCommonAncestor(posts);
  if (ancestor) {
    return { root: ancestor, strategy: "lowest-common-ancestor" };
  }

  // 3. Last resort: body.
  if (doc.body && countPosts(doc.body) >= 1) {
    return { root: doc.body, strategy: "document-body" };
  }
  return null;
}

function collectPostCandidates(doc: Document): Element[] {
  for (const sel of POST_ELEMENT_SELECTORS) {
    const found = [...doc.querySelectorAll(sel)];
    if (found.length >= 1) return found.slice(0, 60);
  }
  const anchors = [...doc.querySelectorAll('a[href*="/comments/"]')];
  const containers: Element[] = [];
  const seen = new Set<string>();
  for (const a of anchors) {
    const m = PERMALINK_RE.exec(a.getAttribute("href") ?? "");
    if (!m || seen.has(m[2]!)) continue;
    seen.add(m[2]!);
    const article = a.closest("article, li, div[data-testid]");
    if (article) containers.push(article);
    if (containers.length >= 60) break;
  }
  return containers;
}

function lowestCommonAncestor(nodes: Element[]): Element | null {
  if (nodes.length === 0) return null;
  if (nodes.length === 1) return nodes[0]!.parentElement;

  const path = (n: Element): Element[] => {
    const chain: Element[] = [];
    let cur: Element | null = n;
    while (cur) {
      chain.push(cur);
      cur = cur.parentElement;
    }
    return chain.reverse();
  };

  let common = path(nodes[0]!);
  for (let i = 1; i < nodes.length; i++) {
    const p = path(nodes[i]!);
    let j = 0;
    while (j < common.length && j < p.length && common[j] === p[j]) j++;
    common = common.slice(0, j);
    if (common.length === 0) break;
  }
  const lca = common[common.length - 1] ?? null;
  if (lca) log.debug("feed LCA depth", common.length);
  return lca;
}
