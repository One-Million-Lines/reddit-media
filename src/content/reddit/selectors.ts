/**
 * Layered, defensive selectors for Reddit's rendered DOM. Reddit's markup is not a
 * public API, so we prefer semantic custom-element names and stable attributes and
 * treat generated CSS class names as unreliable. Every selector here is a *hint*;
 * the extractors always validate what they find.
 */

/** Primary post element in the current "shreddit" web app. */
export const POST_ELEMENT_SELECTORS = [
  "shreddit-post",
  "article[aria-label]",
  '[data-testid="post-container"]',
  '[data-click-id="body"]',
] as const;

/** Candidate feed-root containers, most-specific first. */
export const FEED_ROOT_SELECTORS = [
  "shreddit-feed",
  "main #main-content",
  'div[data-testid="posts-list"]',
  'div[role="feed"]',
  "main",
] as const;

/** Canonical Reddit comments permalink pattern: /r/{sub}/comments/{id}/... */
export const PERMALINK_RE = /\/r\/([A-Za-z0-9_]+)\/comments\/([A-Za-z0-9]+)(?:\/|$)/;
/** Profile-rendered permalink can also appear under /user/{name}/comments/... */
export const PROFILE_PERMALINK_RE =
  /\/(?:user|u)\/[A-Za-z0-9_\-]+\/comments\/([A-Za-z0-9]+)(?:\/|$)/;

/** Media host allow-hints used to classify anchors as media vs navigation. */
export const REDDIT_IMAGE_HOSTS = new Set([
  "i.redd.it",
  "preview.redd.it",
  "external-preview.redd.it",
  "i.reddituploads.com",
]);
export const REDDIT_VIDEO_HOSTS = new Set(["v.redd.it"]);
export const EXTERNAL_VIDEO_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
  "m.youtube.com",
  "vimeo.com",
  "player.vimeo.com",
  "streamable.com",
  "gfycat.com",
  "redgifs.com",
  "www.redgifs.com",
  "twitch.tv",
  "clips.twitch.tv",
]);
export const ANIMATED_IMAGE_HOSTS = new Set(["i.imgur.com", "media.giphy.com"]);

/** Attributes on <shreddit-post> that expose structured metadata. */
export const SHREDDIT_POST_ATTRS = {
  permalink: "permalink",
  contentHref: "content-href",
  author: "author",
  subredditPrefixed: "subreddit-prefixed-name",
  subredditName: "subreddit-name",
  score: "score",
  commentCount: "comment-count",
  created: "created-timestamp",
  title: "post-title",
  postType: "post-type",
  domain: "domain",
  nsfw: "nsfw",
  spoiler: "spoiler",
  promoted: "promoted",
  id: "id",
} as const;

/** Values Reddit uses for shreddit-post `post-type`. */
export const POST_TYPE = {
  image: "image",
  gallery: "gallery",
  video: "video",
  gif: "gif",
  gifvideo: "gifvideo",
  link: "link",
  text: "text",
  crosspost: "crosspost",
} as const;

/** Elements that indicate promoted / ad content. */
export const PROMOTED_HINTS = [
  "shreddit-ad-post",
  '[data-promoted="true"]',
  '[data-testid="promotedlink"]',
] as const;

/** Elements that are NOT posts and should be rejected as candidates. */
export const NON_POST_HINTS = [
  "shreddit-comment",
  "shreddit-recommendation",
  "community-highlight-card",
  "shreddit-comments-page",
] as const;
