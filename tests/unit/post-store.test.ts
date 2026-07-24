import { describe, it, expect } from "vitest";
import { PostStore, mergePosts } from "../../src/content/feed/post-store.js";
import type { NormalizedPost, MediaAsset } from "../../src/content/feed/types.js";

function post(overrides: Partial<NormalizedPost> = {}): NormalizedPost {
  return {
    key: "id:abc",
    permalink: "https://www.reddit.com/r/x/comments/abc/t",
    title: "Title",
    isNsfw: false,
    isSpoiler: false,
    isPromoted: false,
    media: [{ id: "m1", kind: "image", url: "https://i.redd.it/a.jpg", playable: true }],
    extractionCompleteness: "complete",
    sourceIndex: 0,
    firstSeenAt: 1,
    ...overrides,
  };
}

describe("PostStore ingest / dedupe / ordering", () => {
  it("adds new posts and assigns stable monotonic source order", () => {
    const store = new PostStore();
    store.ingest([post({ key: "id:a" }), post({ key: "id:b" })]);
    const all = store.all();
    expect(all.map((p) => p.key)).toEqual(["id:a", "id:b"]);
    expect(all[0]!.sourceIndex).toBe(0);
    expect(all[1]!.sourceIndex).toBe(1);
  });

  it("deduplicates by key and preserves original order on re-ingest", () => {
    const store = new PostStore();
    store.ingest([post({ key: "id:a" }), post({ key: "id:b" })]);
    store.ingest([post({ key: "id:a" })]); // Reddit re-rendered a
    expect(store.size).toBe(2);
    expect(store.all().map((p) => p.key)).toEqual(["id:a", "id:b"]);
    expect(store.all()[0]!.sourceIndex).toBe(0);
  });

  it("emits change notifications with added/updated keys", () => {
    const store = new PostStore();
    const changes: string[][] = [];
    store.subscribe((c) => changes.push(c.added));
    store.ingest([post({ key: "id:a" })]);
    expect(changes[0]).toEqual(["id:a"]);
  });

  it("enforces the safety cap without discarding early items", () => {
    const store = new PostStore(2);
    store.ingest([post({ key: "id:a" }), post({ key: "id:b" }), post({ key: "id:c" })]);
    expect(store.size).toBe(2);
    expect(store.isFull).toBe(true);
    expect(store.hitLimit).toBe(true);
    expect(store.all().map((p) => p.key)).toEqual(["id:a", "id:b"]);
  });

  it("clears all state", () => {
    const store = new PostStore();
    store.ingest([post()]);
    store.clear();
    expect(store.size).toBe(0);
    expect(store.all()).toEqual([]);
  });
});

describe("mergePosts", () => {
  it("fills missing scalar metadata from the incoming post", () => {
    const existing = post({ score: undefined, author: undefined });
    const incoming = post({ score: 100, author: "alice" });
    const merged = mergePosts(existing, incoming);
    expect(merged.score).toBe(100);
    expect(merged.author).toBe("alice");
    expect(merged).not.toBe(existing);
  });

  it("does not overwrite existing scalar values", () => {
    const existing = post({ score: 50 });
    const incoming = post({ score: 999 });
    expect(mergePosts(existing, incoming).score).toBe(50);
  });

  it("prefers richer media (thumbnail link upgraded to real image)", () => {
    const linkOnly = post({
      media: [{ id: "l", kind: "external-link", url: "https://x/y", playable: false }],
    });
    const withImage = post({
      media: [{ id: "i", kind: "image", url: "https://i.redd.it/a.jpg", playable: true }],
    });
    const merged = mergePosts(linkOnly, withImage);
    expect(merged.media[0]!.kind).toBe("image");
  });

  it("prefers a larger gallery and merges distinct slides in order", () => {
    const gallery = (items: MediaAsset[]): MediaAsset => ({
      id: "g",
      kind: "gallery",
      url: items[0]!.url,
      playable: false,
      items,
    });
    const slide = (u: string): MediaAsset => ({ id: u, kind: "image", url: u, playable: true });
    const existing = post({ media: [gallery([slide("a"), slide("b")])] });
    const incoming = post({ media: [gallery([slide("a"), slide("b"), slide("c")])] });
    const merged = mergePosts(existing, incoming);
    const items = merged.media[0]!.items!;
    expect(items.map((s) => s.url)).toEqual(["a", "b", "c"]);
  });

  it("upgrades partial extraction to complete", () => {
    const existing = post({ extractionCompleteness: "partial" });
    const incoming = post({ extractionCompleteness: "complete" });
    expect(mergePosts(existing, incoming).extractionCompleteness).toBe("complete");
  });

  it("returns the same reference when nothing improves", () => {
    const existing = post();
    const incoming = post();
    expect(mergePosts(existing, incoming)).toBe(existing);
  });

  it("promotes flags once set (e.g. NSFW after lazy render)", () => {
    const existing = post({ isNsfw: false });
    const incoming = post({ isNsfw: true });
    expect(mergePosts(existing, incoming).isNsfw).toBe(true);
  });
});
