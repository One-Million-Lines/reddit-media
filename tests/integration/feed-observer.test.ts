import { describe, it, expect, afterEach } from "vitest";
import { RedditAdapter } from "../../src/content/reddit/reddit-adapter.js";
import { PostStore } from "../../src/content/feed/post-store.js";
import { FeedObserver } from "../../src/content/feed/feed-observer.js";
import { CleanupRegistry } from "../../src/content/shared/cleanup.js";
import * as fx from "../fixtures/reddit-dom.js";

const BASE = "https://www.reddit.com/r/pics/";

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe("FeedObserver integration", () => {
  const cleanups: CleanupRegistry[] = [];
  afterEach(() => {
    for (const c of cleanups) c.dispose();
    cleanups.length = 0;
    document.body.innerHTML = "";
  });

  function setup(feed: HTMLElement) {
    document.body.appendChild(feed);
    const store = new PostStore();
    const cleanup = new CleanupRegistry();
    cleanups.push(cleanup);
    const adapter = new RedditAdapter();
    const observer = new FeedObserver(adapter, store, cleanup, BASE);
    return { store, cleanup, adapter, observer };
  }

  it("performs an initial scan and collects existing posts", async () => {
    const feed = fx.feedWith(fx.singleImagePost(), fx.galleryPost());
    const { store, observer } = setup(feed);
    observer.start(feed);
    await delay(30);
    expect(store.size).toBe(2);
  });

  it("adds cards when Reddit appends new posts", async () => {
    const feed = fx.feedWith(fx.singleImagePost());
    const { store, observer } = setup(feed);
    observer.start(feed);
    await delay(30);
    expect(store.size).toBe(1);

    feed.appendChild(fx.galleryPost());
    await delay(200);
    expect(store.size).toBe(2);
  });

  it("does not duplicate a post that Reddit re-renders", async () => {
    const feed = fx.feedWith(fx.singleImagePost());
    const { store, observer } = setup(feed);
    observer.start(feed);
    await delay(30);

    // Re-append an identical post (same permalink/id).
    feed.appendChild(fx.singleImagePost());
    await delay(200);
    expect(store.size).toBe(1);
  });

  it("retains collected posts after Reddit virtualizes (removes) old nodes", async () => {
    const first = fx.singleImagePost();
    const feed = fx.feedWith(first, fx.galleryPost());
    const { store, observer } = setup(feed);
    observer.start(feed);
    await delay(30);
    expect(store.size).toBe(2);

    // Simulate virtualization: remove the first node from the DOM.
    feed.removeChild(first);
    await delay(200);
    expect(store.size).toBe(2); // still present in the store
  });

  it("merges richer media when lazy loading upgrades a poster-only video", async () => {
    const videoPost = fx.redditVideoPosterOnly();
    const feed = fx.feedWith(videoPost);
    const { store, observer } = setup(feed);
    observer.start(feed);
    await delay(30);

    const key = store.all()[0]!.key;
    expect(store.get(key)!.media[0]!.playable).toBe(false);

    // Lazy load: a playable <video> appears inside the existing post.
    const player = videoPost.querySelector("shreddit-player")!;
    const video = document.createElement("video");
    video.setAttribute("src", "https://v.redd.it/vid002/DASH_720.mp4");
    player.appendChild(video);
    await delay(200);

    expect(store.size).toBe(1); // merged, not duplicated
    expect(store.get(key)!.media[0]!.playable).toBe(true);
  });
});
