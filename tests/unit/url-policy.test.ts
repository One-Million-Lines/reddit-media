import { describe, it, expect } from "vitest";
import {
  isAllowedRedditUrl,
  classifyRedditRoute,
  allowedHosts,
} from "../../src/content/shared/url-policy.js";

describe("url allow-list", () => {
  it("accepts canonical www.reddit.com over https", () => {
    expect(isAllowedRedditUrl("https://www.reddit.com/r/pics/")).toBe(true);
    expect(isAllowedRedditUrl("https://www.reddit.com/")).toBe(true);
  });

  it("rejects lookalike domains", () => {
    expect(isAllowedRedditUrl("https://reddit.com.example.org/r/pics")).toBe(false);
    expect(isAllowedRedditUrl("https://www.reddit.com.evil.io/")).toBe(false);
    expect(isAllowedRedditUrl("https://notreddit.com/")).toBe(false);
    expect(isAllowedRedditUrl("https://wwwreddit.com/")).toBe(false);
  });

  it("rejects non-https and embedded credentials", () => {
    expect(isAllowedRedditUrl("http://www.reddit.com/")).toBe(false);
    expect(isAllowedRedditUrl("https://user:pass@www.reddit.com/")).toBe(false);
    expect(isAllowedRedditUrl("ftp://www.reddit.com/")).toBe(false);
  });

  it("rejects other reddit hosts not on the allow-list", () => {
    expect(isAllowedRedditUrl("https://old.reddit.com/r/pics")).toBe(false);
    expect(isAllowedRedditUrl("https://reddit.com/r/pics")).toBe(false);
    expect(isAllowedRedditUrl("https://np.reddit.com/r/pics")).toBe(false);
  });

  it("rejects nullish and malformed", () => {
    expect(isAllowedRedditUrl(null)).toBe(false);
    expect(isAllowedRedditUrl(undefined)).toBe(false);
    expect(isAllowedRedditUrl("not a url")).toBe(false);
    expect(isAllowedRedditUrl("")).toBe(false);
  });

  it("exposes the allow-list for diagnostics", () => {
    expect(allowedHosts()).toContain("www.reddit.com");
  });
});

describe("route classification", () => {
  it("classifies subreddit feeds", () => {
    const r = classifyRedditRoute("https://www.reddit.com/r/pics/?feed=home");
    expect(r.kind).toBe("subreddit");
    expect(r.label).toBe("r/pics");
    expect(r.routeKey).toBe("www.reddit.com/r/pics");
  });

  it("classifies user feeds (user and u prefixes)", () => {
    expect(classifyRedditRoute("https://www.reddit.com/user/alice/").label).toBe("u/alice");
    expect(classifyRedditRoute("https://www.reddit.com/u/bob").label).toBe("u/bob");
    expect(classifyRedditRoute("https://www.reddit.com/user/alice/").kind).toBe("user");
  });

  it("classifies home, search, popular", () => {
    expect(classifyRedditRoute("https://www.reddit.com/").kind).toBe("home");
    expect(classifyRedditRoute("https://www.reddit.com/search/?q=cats").kind).toBe("search");
    expect(classifyRedditRoute("https://www.reddit.com/r/popular").kind).toBe("listing");
  });

  it("produces stable route keys ignoring query/hash", () => {
    const a = classifyRedditRoute("https://www.reddit.com/r/pics/?a=1#x");
    const b = classifyRedditRoute("https://www.reddit.com/r/pics#y");
    expect(a.routeKey).toBe(b.routeKey);
  });
});
