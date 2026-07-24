import { describe, it, expect, beforeEach } from "vitest";
import { RedditAdapter } from "../../src/content/reddit/reddit-adapter.js";
import { normalizePost } from "../../src/content/reddit/post-extractor.js";
import * as fx from "../fixtures/reddit-dom.js";

const BASE = "https://www.reddit.com/r/pics/";

function normalize(el: HTMLElement) {
  return normalizePost(el, { base: BASE, sourceIndex: 0, now: 1 });
}

describe("media extraction from DOM fixtures", () => {
  it("extracts a single image as one asset with a preview thumbnail", () => {
    const post = normalize(fx.singleImagePost());
    expect(post).not.toBeNull();
    expect(post!.media).toHaveLength(1);
    const asset = post!.media[0]!;
    expect(asset.kind).toBe("image");
    expect(asset.url).toContain("i.redd.it/img001.jpg");
    expect(asset.thumbnailUrl).toContain("width=1080"); // largest srcset preview
    expect(asset.playable).toBe(true);
  });

  it("extracts every gallery slide in order and marks completeness", () => {
    const post = normalize(fx.galleryPost());
    const gallery = post!.media[0]!;
    expect(gallery.kind).toBe("gallery");
    expect(gallery.items).toHaveLength(3);
    expect(gallery.items!.map((s) => s.url)).toEqual([
      "https://preview.redd.it/gal001_1.jpg?width=1080",
      "https://preview.redd.it/gal001_2.jpg?width=1080",
      "https://preview.redd.it/gal001_3.jpg?width=1080",
    ]);
    expect(post!.extractionCompleteness).toBe("complete");
  });

  it("marks partial completeness when not all slides are rendered", () => {
    const post = normalize(fx.partialGalleryPost());
    expect(post!.media[0]!.items).toHaveLength(2);
    expect(post!.extractionCompleteness).toBe("partial");
  });

  it("detects animated images (gif)", () => {
    const post = normalize(fx.gifPost());
    expect(post!.media[0]!.kind).toBe("animated-image");
  });

  it("extracts a Reddit video with a playable source", () => {
    const post = normalize(fx.redditVideoWithSource());
    const asset = post!.media[0]!;
    expect(asset.kind).toBe("reddit-video");
    expect(asset.playable).toBe(true);
    expect(asset.url).toContain("DASH_720.mp4");
    expect(asset.posterUrl).toContain("poster");
  });

  it("falls back to poster-only for Reddit video without a source", () => {
    const post = normalize(fx.redditVideoPosterOnly());
    const asset = post!.media[0]!;
    expect(asset.kind).toBe("reddit-video");
    expect(asset.playable).toBe(false);
    expect(asset.posterUrl).toContain("poster");
  });

  it("classifies external video hosts and keeps the thumbnail", () => {
    const post = normalize(fx.externalVideoPost());
    const asset = post!.media[0]!;
    expect(asset.kind).toBe("external-video");
    expect(asset.playable).toBe(false);
    expect(asset.thumbnailUrl).toContain("thumb");
    expect(asset.url).toContain("youtube.com");
  });

  it("produces an external-link card for generic links", () => {
    const post = normalize(fx.externalLinkPost());
    expect(post!.media[0]!.kind).toBe("external-link");
  });

  it("returns a post with no media for text-only posts", () => {
    const post = normalize(fx.textOnlyPost());
    expect(post).not.toBeNull();
    expect(post!.media).toHaveLength(0);
  });

  it("handles crossposts with a stable id", () => {
    const post = normalize(fx.crosspostPost());
    expect(post!.postId).toBe("xp001");
    expect(post!.media[0]!.kind).toBe("image");
  });

  it("detects NSFW and spoiler flags", () => {
    expect(normalize(fx.nsfwPost())!.isNsfw).toBe(true);
    expect(normalize(fx.spoilerPost())!.isSpoiler).toBe(true);
  });

  it("returns null for unsupported/changed markup", () => {
    expect(normalize(fx.unsupportedMarkup())).toBeNull();
  });
});

describe("adapter candidate identification", () => {
  let adapter: RedditAdapter;
  beforeEach(() => {
    adapter = new RedditAdapter();
  });

  it("finds all post candidates in DOM order", () => {
    const feed = fx.feedWith(fx.singleImagePost(), fx.galleryPost(), fx.gifPost());
    const candidates = adapter.findCandidates(feed);
    expect(candidates).toHaveLength(3);
  });

  it("rejects promoted posts by default", () => {
    const feed = fx.feedWith(fx.singleImagePost(), fx.promotedPost());
    const candidates = adapter.findCandidates(feed);
    expect(candidates).toHaveLength(1);
  });

  it("includes promoted posts when explicitly enabled", () => {
    const permissive = new RedditAdapter({ includePromoted: true });
    const feed = fx.feedWith(fx.singleImagePost(), fx.promotedPost());
    expect(permissive.findCandidates(feed)).toHaveLength(2);
  });

  it("locates the feed root", () => {
    const feed = fx.feedWith(fx.singleImagePost(), fx.galleryPost());
    document.body.appendChild(feed);
    const located = adapter.locateFeed(document);
    expect(located).not.toBeNull();
    document.body.removeChild(feed);
  });
});
