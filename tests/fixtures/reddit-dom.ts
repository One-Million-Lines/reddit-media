/**
 * Sanitized DOM fixtures resembling Reddit's rendered "shreddit" markup. No real
 * user data; all names, ids, and URLs are synthetic. Built as detached DOM so the
 * adapter can be tested without a live page.
 */

export interface FixtureOptions {
  id?: string;
  subreddit?: string;
  author?: string;
  title?: string;
  score?: string;
  comments?: string;
  nsfw?: boolean;
  spoiler?: boolean;
  promoted?: boolean;
}

function base(postType: string, opts: FixtureOptions = {}): HTMLElement {
  const id = opts.id ?? "abc123";
  const sub = opts.subreddit ?? "pics";
  const post = document.createElement("shreddit-post");
  post.setAttribute("permalink", `/r/${sub}/comments/${id}/some_title/`);
  post.setAttribute("post-title", opts.title ?? "A synthetic post title");
  post.setAttribute("subreddit-prefixed-name", `r/${sub}`);
  post.setAttribute("author", opts.author ?? "synthetic_user");
  post.setAttribute("post-type", postType);
  post.setAttribute("created-timestamp", "2024-01-01T00:00:00.000Z");
  if (opts.score != null) post.setAttribute("score", opts.score);
  if (opts.comments != null) post.setAttribute("comment-count", opts.comments);
  if (opts.nsfw) post.setAttribute("nsfw", "true");
  if (opts.spoiler) post.setAttribute("spoiler", "true");
  if (opts.promoted) post.setAttribute("promoted", "true");
  return post;
}

export function singleImagePost(opts?: FixtureOptions): HTMLElement {
  const post = base("image", { id: "img001", ...opts });
  post.setAttribute("content-href", "https://i.redd.it/img001.jpg");
  const img = document.createElement("img");
  img.setAttribute("src", "https://preview.redd.it/img001.jpg?width=640");
  img.setAttribute(
    "srcset",
    "https://preview.redd.it/img001.jpg?width=320 320w, https://preview.redd.it/img001.jpg?width=1080 1080w",
  );
  img.setAttribute("alt", "synthetic");
  post.appendChild(img);
  return post;
}

export function galleryPost(opts?: FixtureOptions): HTMLElement {
  const post = base("gallery", { id: "gal001", ...opts });
  const carousel = document.createElement("gallery-carousel");
  carousel.setAttribute("total-items", "3");
  for (const n of [1, 2, 3]) {
    const li = document.createElement("li");
    const img = document.createElement("img");
    img.setAttribute("src", `https://preview.redd.it/gal001_${n}.jpg?width=1080`);
    li.appendChild(img);
    carousel.appendChild(li);
  }
  post.appendChild(carousel);
  return post;
}

export function partialGalleryPost(): HTMLElement {
  const post = base("gallery", { id: "gal002" });
  const carousel = document.createElement("gallery-carousel");
  carousel.setAttribute("total-items", "5"); // only 2 rendered
  for (const n of [1, 2]) {
    const img = document.createElement("img");
    img.setAttribute("src", `https://preview.redd.it/gal002_${n}.jpg`);
    carousel.appendChild(img);
  }
  post.appendChild(carousel);
  return post;
}

export function gifPost(): HTMLElement {
  const post = base("gif", { id: "gif001" });
  post.setAttribute("content-href", "https://i.redd.it/gif001.gif");
  const img = document.createElement("img");
  img.setAttribute("src", "https://i.redd.it/gif001.gif");
  post.appendChild(img);
  return post;
}

export function redditVideoWithSource(): HTMLElement {
  const post = base("video", { id: "vid001" });
  post.setAttribute("content-href", "https://v.redd.it/vid001");
  const player = document.createElement("shreddit-player");
  player.setAttribute("poster", "https://external-preview.redd.it/vid001_poster.jpg");
  const video = document.createElement("video");
  video.setAttribute("src", "https://v.redd.it/vid001/DASH_720.mp4");
  video.setAttribute("poster", "https://external-preview.redd.it/vid001_poster.jpg");
  player.appendChild(video);
  post.appendChild(player);
  return post;
}

export function redditVideoPosterOnly(): HTMLElement {
  const post = base("video", { id: "vid002" });
  post.setAttribute("content-href", "https://v.redd.it/vid002");
  const player = document.createElement("shreddit-player");
  player.setAttribute("poster", "https://external-preview.redd.it/vid002_poster.jpg");
  post.appendChild(player);
  return post;
}

export function externalVideoPost(): HTMLElement {
  const post = base("link", { id: "ext001" });
  post.setAttribute("content-href", "https://www.youtube.com/watch?v=synthetic");
  post.setAttribute("domain", "youtube.com");
  const img = document.createElement("img");
  img.setAttribute("slot", "thumbnail");
  img.setAttribute("src", "https://external-preview.redd.it/ext001_thumb.jpg");
  post.appendChild(img);
  return post;
}

export function externalLinkPost(): HTMLElement {
  const post = base("link", { id: "ext002" });
  post.setAttribute("content-href", "https://example.com/article");
  post.setAttribute("domain", "example.com");
  const a = document.createElement("a");
  a.setAttribute("href", "https://example.com/article");
  a.textContent = "External article";
  post.appendChild(a);
  return post;
}

export function textOnlyPost(): HTMLElement {
  const post = base("text", { id: "txt001" });
  const body = document.createElement("div");
  body.textContent = "Just a text discussion with no media.";
  post.appendChild(body);
  return post;
}

export function crosspostPost(): HTMLElement {
  const post = base("crosspost", { id: "xp001", subreddit: "funny" });
  post.setAttribute("content-href", "https://i.redd.it/xp001.jpg");
  const img = document.createElement("img");
  img.setAttribute("src", "https://preview.redd.it/xp001.jpg?width=640");
  post.appendChild(img);
  return post;
}

export function promotedPost(): HTMLElement {
  const post = base("image", { id: "ad001", promoted: true });
  post.setAttribute("content-href", "https://i.redd.it/ad001.jpg");
  const img = document.createElement("img");
  img.setAttribute("src", "https://preview.redd.it/ad001.jpg");
  post.appendChild(img);
  return post;
}

export function nsfwPost(): HTMLElement {
  return singleImagePost({ id: "nsfw001", nsfw: true });
}

export function spoilerPost(): HTMLElement {
  return singleImagePost({ id: "spoil001", spoiler: true });
}

/** A container element that is clearly not a post (changed/unsupported markup). */
export function unsupportedMarkup(): HTMLElement {
  const div = document.createElement("div");
  div.className = "some-random-widget";
  div.textContent = "Community recommendations";
  return div;
}

/** Build a feed root containing the given posts, in order. */
export function feedWith(...posts: HTMLElement[]): HTMLElement {
  const feed = document.createElement("shreddit-feed");
  for (const p of posts) feed.appendChild(p);
  return feed;
}
