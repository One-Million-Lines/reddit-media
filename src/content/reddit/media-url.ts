/**
 * Media URL validation and srcset selection. These are the security-critical
 * gatekeepers for anything the UI will assign to an <img src> or <video src>.
 *
 * Rules:
 *  - Only https: URLs are accepted for network media.
 *  - blob: URLs are accepted ONLY when already attached to a visible Reddit media
 *    element (the caller passes `allowBlob: true` in that narrow case).
 *  - javascript:, data:, file:, chrome-extension:, and malformed URLs are rejected.
 *  - Signed URLs (with query params) are preserved and only kept in memory.
 */

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_name",
  "share_id",
  "ref_source",
  "ref_campaign",
  "correlation_id",
  "$deep_link",
  "$3p",
]);

export interface UrlValidationOptions {
  allowBlob?: boolean;
  base?: string;
}

/**
 * Validate and normalize a media URL. Returns the resolved absolute URL string,
 * or undefined if it must be rejected.
 */
export function validateMediaUrl(
  raw: string | null | undefined,
  options: UrlValidationOptions = {},
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Blob URLs cannot be re-parsed against a base and are only allowed inline.
  if (trimmed.startsWith("blob:")) {
    if (!options.allowBlob) return undefined;
    // Accept blobs whose inner origin is https (Reddit media) — reject others.
    const inner = trimmed.slice("blob:".length);
    let innerUrl: URL;
    try {
      innerUrl = new URL(inner);
    } catch {
      return undefined;
    }
    return innerUrl.protocol === "https:" ? trimmed : undefined;
  }

  let url: URL;
  try {
    url = options.base ? new URL(trimmed, options.base) : new URL(trimmed);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  return url.toString();
}

/** Remove known tracking parameters without disturbing media signatures. */
export function stripTrackingParams(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  let changed = false;
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  return changed ? url.toString() : rawUrl;
}

export interface SrcsetCandidate {
  url: string;
  width: number;
  density: number;
}

/** Parse a srcset attribute into structured candidates. */
export function parseSrcset(srcset: string | null | undefined): SrcsetCandidate[] {
  if (!srcset) return [];
  const out: SrcsetCandidate[] = [];
  for (const part of srcset.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [url, descriptor] = trimmed.split(/\s+/, 2);
    if (!url) continue;
    let width = 0;
    let density = 1;
    if (descriptor) {
      if (descriptor.endsWith("w")) width = Number(descriptor.slice(0, -1)) || 0;
      else if (descriptor.endsWith("x")) density = Number(descriptor.slice(0, -1)) || 1;
    }
    out.push({ url, width, density });
  }
  return out;
}

/**
 * Pick the highest-resolution usable candidate from a srcset string. Prefers the
 * largest width descriptor; falls back to the highest density; returns the first
 * valid https URL if there are no descriptors. Returns undefined when nothing
 * validates.
 */
export function pickBestFromSrcset(
  srcset: string | null | undefined,
  base?: string,
): string | undefined {
  const candidates = parseSrcset(srcset);
  if (candidates.length === 0) return undefined;

  const sorted = [...candidates].sort((a, b) => {
    if (b.width !== a.width) return b.width - a.width;
    return b.density - a.density;
  });
  for (const candidate of sorted) {
    const valid = validateMediaUrl(candidate.url, base ? { base } : {});
    if (valid) return valid;
  }
  return undefined;
}

/** Best-effort host extraction for display and grouping. */
export function hostOf(rawUrl: string): string | undefined {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return undefined;
  }
}
