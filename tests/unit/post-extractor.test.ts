import { describe, it, expect } from "vitest";
import {
  normalizePermalink,
  deriveKey,
  extractPermalink,
} from "../../src/content/reddit/post-extractor.js";
import { singleImagePost } from "../fixtures/reddit-dom.js";

describe("normalizePermalink", () => {
  it("produces an absolute, query-less canonical url", () => {
    expect(normalizePermalink("/r/pics/comments/abc/title/?utm=1#x")).toBe(
      "https://www.reddit.com/r/pics/comments/abc/title",
    );
  });

  it("keeps absolute reddit urls but strips query", () => {
    expect(
      normalizePermalink("https://www.reddit.com/r/pics/comments/abc/title/?a=1"),
    ).toBe("https://www.reddit.com/r/pics/comments/abc/title");
  });
});

describe("extractPermalink", () => {
  it("reads the permalink attribute and post id", () => {
    const post = singleImagePost();
    const result = extractPermalink(post);
    expect(result?.postId).toBe("img001");
    expect(result?.permalink).toContain("/r/pics/comments/img001/");
  });

  it("returns null when there is no comments permalink", () => {
    const div = document.createElement("div");
    div.textContent = "not a post";
    expect(extractPermalink(div)).toBeNull();
  });
});

describe("deriveKey", () => {
  it("prefers the post id", () => {
    expect(deriveKey("abc", "https://x/y", "t", "u")).toBe("id:abc");
  });
  it("falls back to permalink then hash", () => {
    expect(deriveKey(undefined, "https://x/y", "t", "u")).toBe("pl:https://x/y");
    expect(deriveKey(undefined, "", "t", "u")).toMatch(/^h:/);
  });
  it("is deterministic for the hash fallback", () => {
    expect(deriveKey(undefined, "", "t", "u")).toBe(deriveKey(undefined, "", "t", "u"));
  });
});
