/**
 * Post normalization. Derives the stable key, permalink, and metadata for a
 * candidate post element and attaches extracted media. All text is read via
 * textContent/attributes and normalized — never interpreted as markup.
 */
import type { NormalizedPost } from "../feed/types.js";
import { extractMedia } from "./media-extractor.js";
import { parseAbbreviatedCount } from "./counts.js";
import { validateMediaUrl } from "./media-url.js";
import {
  SHREDDIT_POST_ATTRS,
  PERMALINK_RE,
  PROFILE_PERMALINK_RE,
  PROMOTED_HINTS,
} from "./selectors.js";
import { hashString, normalizeWhitespace } from "../shared/hash.js";
import { t } from "../shared/i18n.js";

const REDDIT_ORIGIN = "https://www.reddit.com";

export interface PostContext {
  base: string;
  sourceIndex: number;
  now: number;
}

/** Extract the canonical permalink and post id from a post element. */
export function extractPermalink(post: Element): {
  permalink: string;
  postId?: string;
} | null {
  // 1. shreddit-post exposes a permalink attribute directly.
  const attr = post.getAttribute(SHREDDIT_POST_ATTRS.permalink);
  if (attr) {
    const m = PERMALINK_RE.exec(attr) || PROFILE_PERMALINK_RE.exec(attr);
    return {
      permalink: normalizePermalink(attr),
      ...(m ? { postId: pickId(m) } : {}),
    };
  }
  // 2. Fall back to the first comments anchor.
  const anchors = post.querySelectorAll('a[href*="/comments/"]');
  for (const a of anchors) {
    const href = a.getAttribute("href") ?? "";
    const m = PERMALINK_RE.exec(href) || PROFILE_PERMALINK_RE.exec(href);
    if (m) {
      return { permalink: normalizePermalink(href), postId: pickId(m) };
    }
  }
  return null;
}

function pickId(match: RegExpExecArray): string {
  // PERMALINK_RE captures id in group 2; PROFILE_PERMALINK_RE in group 1.
  return match[2] ?? match[1] ?? "";
}

/** Normalize a permalink to an absolute, query-less canonical path. */
export function normalizePermalink(raw: string): string {
  try {
    const url = new URL(raw, REDDIT_ORIGIN);
    // Drop query and hash; keep trailing slash consistent.
    let path = url.pathname.replace(/\/+$/, "");
    return `${REDDIT_ORIGIN}${path}`;
  } catch {
    return raw;
  }
}

function readAttrText(post: Element, attr: string): string | undefined {
  const v = post.getAttribute(attr);
  return v == null ? undefined : normalizeWhitespace(v) || undefined;
}

function readTitle(post: Element): string {
  const attr = readAttrText(post, SHREDDIT_POST_ATTRS.title);
  if (attr) return attr;
  // Fallbacks: aria-label on the article, or a heading/anchor text.
  const heading = post.querySelector('a[slot="title"], h1, h2, h3, [id^="post-title"]');
  if (heading?.textContent) return normalizeWhitespace(heading.textContent);
  const aria = post.getAttribute("aria-label");
  if (aria) return normalizeWhitespace(aria);
  return t("untitledPost");
}

function readBooleanAttr(post: Element, attr: string): boolean {
  const v = post.getAttribute(attr);
  if (v == null) return false;
  return v === "" || v === "true" || v === attr;
}

function detectPromoted(post: Element): boolean {
  if (readBooleanAttr(post, SHREDDIT_POST_ATTRS.promoted)) return true;
  for (const hint of PROMOTED_HINTS) {
    if (post.matches(hint) || post.querySelector(hint)) return true;
  }
  // Text badge fallback.
  const badge = post.querySelector('[class*="promoted" i], [aria-label*="promoted" i]');
  return !!badge;
}

function detectNsfw(post: Element): boolean {
  if (readBooleanAttr(post, SHREDDIT_POST_ATTRS.nsfw)) return true;
  return !!post.querySelector('[class*="nsfw" i], [aria-label*="nsfw" i]');
}

function detectSpoiler(post: Element): boolean {
  if (readBooleanAttr(post, SHREDDIT_POST_ATTRS.spoiler)) return true;
  return !!post.querySelector('[class*="spoiler" i], [aria-label*="spoiler" i]');
}

function readSubreddit(post: Element): string | undefined {
  const prefixed = readAttrText(post, SHREDDIT_POST_ATTRS.subredditPrefixed);
  if (prefixed) return prefixed.replace(/^\/?r\//, "").replace(/^r\//, "");
  const name = readAttrText(post, SHREDDIT_POST_ATTRS.subredditName);
  if (name) return name;
  const link = post.querySelector('a[href^="/r/"]');
  const m = link ? /^\/r\/([A-Za-z0-9_]+)/.exec(link.getAttribute("href") ?? "") : null;
  return m ? m[1] : undefined;
}

function readAuthor(post: Element): string | undefined {
  const attr = readAttrText(post, SHREDDIT_POST_ATTRS.author);
  if (attr) return attr.replace(/^u\//, "");
  const link = post.querySelector('a[href^="/user/"], a[href^="/u/"]');
  const m = link
    ? /^\/(?:user|u)\/([A-Za-z0-9_\-]+)/.exec(link.getAttribute("href") ?? "")
    : null;
  return m ? m[1] : undefined;
}

function readScore(post: Element): number | undefined {
  const attr = post.getAttribute(SHREDDIT_POST_ATTRS.score);
  if (attr != null) {
    const n = Number(attr);
    if (Number.isFinite(n)) return n;
  }
  const el = post.querySelector('[class*="score" i], [aria-label*="upvote" i]');
  return parseAbbreviatedCount(el?.textContent);
}

function readCommentCount(post: Element): number | undefined {
  const attr = post.getAttribute(SHREDDIT_POST_ATTRS.commentCount);
  if (attr != null) {
    const n = Number(attr);
    if (Number.isFinite(n)) return n;
  }
  const el = post.querySelector('a[href*="/comments/"] [class*="comment" i], [aria-label*="comment" i]');
  return parseAbbreviatedCount(el?.textContent);
}

function readCreatedAt(post: Element): string | undefined {
  const attr = readAttrText(post, SHREDDIT_POST_ATTRS.created);
  if (attr) return attr;
  const time = post.querySelector("time[datetime]");
  return time?.getAttribute("datetime") ?? undefined;
}

/**
 * Build a NormalizedPost from a post element. Returns null when no permalink can
 * be derived (not a real post candidate).
 */
export function normalizePost(
  post: Element,
  ctx: PostContext,
): NormalizedPost | null {
  const link = extractPermalink(post);
  if (!link) return null;

  const { media, completeness } = extractMedia(post, ctx.base);
  const title = readTitle(post);
  const canonicalAttr = post.getAttribute(SHREDDIT_POST_ATTRS.contentHref);
  const canonicalUrl = canonicalAttr
    ? validateMediaUrl(canonicalAttr, { base: ctx.base })
    : undefined;

  const key = deriveKey(link.postId, link.permalink, title, media[0]?.url);

  const result: NormalizedPost = {
    key,
    permalink: link.permalink,
    title,
    isNsfw: detectNsfw(post),
    isSpoiler: detectSpoiler(post),
    isPromoted: detectPromoted(post),
    media,
    extractionCompleteness: completeness,
    sourceIndex: ctx.sourceIndex,
    firstSeenAt: ctx.now,
  };
  if (link.postId) result.postId = link.postId;
  if (canonicalUrl) result.canonicalUrl = canonicalUrl;
  const subreddit = readSubreddit(post);
  if (subreddit) result.subreddit = subreddit;
  const author = readAuthor(post);
  if (author) result.author = author;
  const score = readScore(post);
  if (score != null) result.score = score;
  const commentCount = readCommentCount(post);
  if (commentCount != null) result.commentCount = commentCount;
  const createdAt = readCreatedAt(post);
  if (createdAt) result.createdAt = createdAt;

  return result;
}

/** Primary key = post id; fall back to permalink; last resort deterministic hash. */
export function deriveKey(
  postId: string | undefined,
  permalink: string,
  title: string,
  firstMediaUrl: string | undefined,
): string {
  if (postId) return `id:${postId}`;
  if (permalink) return `pl:${permalink}`;
  return `h:${hashString(`${title}|${firstMediaUrl ?? ""}`)}`;
}
