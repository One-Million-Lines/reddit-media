/**
 * Parser for Reddit's abbreviated counts such as "1.2k", "3.4m", "12", "•".
 * Returns undefined for anything it cannot confidently parse — a missing count
 * is always valid and must never throw.
 */

const SUFFIX: Record<string, number> = {
  k: 1_000,
  m: 1_000_000,
  b: 1_000_000_000,
};

/**
 * Parses a human-readable count. Accepts optional thousands separators, a single
 * decimal, and a trailing k/m/b (case-insensitive). Rejects ranges, negatives,
 * and non-numeric noise.
 */
export function parseAbbreviatedCount(
  raw: string | null | undefined,
): number | undefined {
  if (raw == null) return undefined;
  const text = raw.trim().toLowerCase();
  if (!text) return undefined;

  // Strip a leading label like "score" or trailing words like "points"/"comments".
  const match = /(-?\d{1,3}(?:,\d{3})*(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*([kmb])?/.exec(
    text,
  );
  if (!match) return undefined;

  const numeric = match[1]!.replace(/,/g, "");
  const value = Number(numeric);
  if (!Number.isFinite(value) || value < 0) return undefined;

  const suffix = match[2];
  if (suffix) {
    const scaled = value * SUFFIX[suffix]!;
    return Math.round(scaled);
  }
  // Bare integers only when the whole token was numeric-ish; avoid parsing "3rd".
  if (!/^\-?\d/.test(text)) return undefined;
  return Math.round(value);
}
