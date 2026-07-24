import { describe, it, expect } from "vitest";
import {
  validateMediaUrl,
  stripTrackingParams,
  parseSrcset,
  pickBestFromSrcset,
  hostOf,
} from "../../src/content/reddit/media-url.js";

describe("validateMediaUrl", () => {
  it("accepts https urls", () => {
    expect(validateMediaUrl("https://i.redd.it/a.jpg")).toBe("https://i.redd.it/a.jpg");
  });

  it("resolves relative urls against a base", () => {
    expect(validateMediaUrl("/media/a.jpg", { base: "https://www.reddit.com/r/x" })).toBe(
      "https://www.reddit.com/media/a.jpg",
    );
  });

  it("rejects non-https, javascript, data, and malformed urls", () => {
    expect(validateMediaUrl("http://i.redd.it/a.jpg")).toBeUndefined();
    expect(validateMediaUrl("javascript:alert(1)")).toBeUndefined();
    expect(validateMediaUrl("data:image/png;base64,AAAA")).toBeUndefined();
    expect(validateMediaUrl("file:///etc/passwd")).toBeUndefined();
    expect(validateMediaUrl("::::")).toBeUndefined();
    expect(validateMediaUrl("")).toBeUndefined();
    expect(validateMediaUrl(null)).toBeUndefined();
  });

  it("only allows blob urls when explicitly permitted and https-backed", () => {
    const blob = "blob:https://www.reddit.com/1234";
    expect(validateMediaUrl(blob)).toBeUndefined();
    expect(validateMediaUrl(blob, { allowBlob: true })).toBe(blob);
    expect(validateMediaUrl("blob:http://evil/1", { allowBlob: true })).toBeUndefined();
  });
});

describe("stripTrackingParams", () => {
  it("removes known tracking params but preserves signatures", () => {
    const url = "https://preview.redd.it/a.jpg?width=640&s=SIGNATURE&utm_source=share";
    const cleaned = stripTrackingParams(url);
    expect(cleaned).toContain("width=640");
    expect(cleaned).toContain("s=SIGNATURE");
    expect(cleaned).not.toContain("utm_source");
  });

  it("returns the input unchanged when nothing to strip", () => {
    const url = "https://i.redd.it/a.jpg";
    expect(stripTrackingParams(url)).toBe(url);
  });
});

describe("srcset parsing and selection", () => {
  it("parses width and density descriptors", () => {
    const parsed = parseSrcset("a.jpg 320w, b.jpg 640w, c.jpg 2x");
    expect(parsed).toHaveLength(3);
    expect(parsed[1]).toMatchObject({ url: "b.jpg", width: 640 });
    expect(parsed[2]).toMatchObject({ url: "c.jpg", density: 2 });
  });

  it("picks the largest width candidate that validates", () => {
    const srcset =
      "https://preview.redd.it/a.jpg?width=320 320w, https://preview.redd.it/a.jpg?width=1080 1080w";
    expect(pickBestFromSrcset(srcset)).toBe("https://preview.redd.it/a.jpg?width=1080");
  });

  it("skips invalid candidates", () => {
    const srcset = "javascript:bad 999w, https://preview.redd.it/a.jpg?width=640 640w";
    expect(pickBestFromSrcset(srcset)).toBe("https://preview.redd.it/a.jpg?width=640");
  });

  it("returns undefined for empty srcset", () => {
    expect(pickBestFromSrcset("")).toBeUndefined();
    expect(pickBestFromSrcset(null)).toBeUndefined();
  });
});

describe("hostOf", () => {
  it("extracts hostnames", () => {
    expect(hostOf("https://i.redd.it/a.jpg")).toBe("i.redd.it");
    expect(hostOf("garbage")).toBeUndefined();
  });
});
