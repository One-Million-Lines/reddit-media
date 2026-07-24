import { describe, it, expect } from "vitest";
import { parseAbbreviatedCount } from "../../src/content/reddit/counts.js";

describe("parseAbbreviatedCount", () => {
  it("parses bare integers", () => {
    expect(parseAbbreviatedCount("0")).toBe(0);
    expect(parseAbbreviatedCount("42")).toBe(42);
    expect(parseAbbreviatedCount("1,234")).toBe(1234);
  });

  it("parses k/m/b suffixes case-insensitively", () => {
    expect(parseAbbreviatedCount("1.2k")).toBe(1200);
    expect(parseAbbreviatedCount("3.4K")).toBe(3400);
    expect(parseAbbreviatedCount("2m")).toBe(2_000_000);
    expect(parseAbbreviatedCount("1.5M")).toBe(1_500_000);
    expect(parseAbbreviatedCount("1b")).toBe(1_000_000_000);
  });

  it("returns undefined for missing or non-numeric values", () => {
    expect(parseAbbreviatedCount(null)).toBeUndefined();
    expect(parseAbbreviatedCount(undefined)).toBeUndefined();
    expect(parseAbbreviatedCount("")).toBeUndefined();
    expect(parseAbbreviatedCount("•")).toBeUndefined();
    expect(parseAbbreviatedCount("vote")).toBeUndefined();
    expect(parseAbbreviatedCount("3rd")).toBe(3); // leading digit tolerated
  });

  it("ignores surrounding text", () => {
    expect(parseAbbreviatedCount("1.2k upvotes")).toBe(1200);
    expect(parseAbbreviatedCount("  56  ")).toBe(56);
  });

  it("rejects negatives", () => {
    expect(parseAbbreviatedCount("-5")).toBeUndefined();
  });
});
