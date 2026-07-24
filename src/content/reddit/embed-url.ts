/**
 * Build iframe embed URLs from known external video host patterns. Returns
 * undefined when no embed is available for the given URL. Only whitelisted,
 * statically-derived patterns are used — no fetching, no reverse-engineering.
 *
 * Supported hosts:
 *   - YouTube (youtube.com/watch, youtu.be)  → youtube-nocookie.com/embed
 *   - Vimeo                                  → player.vimeo.com/video
 *   - Streamable                             → streamable.com/e
 *   - Redgifs                                → redgifs.com/ifr
 *   - Twitch clips                           → clips.twitch.tv embed
 *   - Imgur gifv/mp4/gif                     → direct video source (not iframe)
 */

export interface EmbedInfo {
  /** URL to use as iframe src. */
  iframeUrl: string;
  /** Suggested aspect ratio string for the container, e.g. "16 / 9". */
  aspectRatio: string;
}

export function buildEmbedInfo(rawUrl: string): EmbedInfo | undefined {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  const host = url.hostname.replace(/^www\./, "").toLowerCase();

  // ── YouTube ──────────────────────────────────────────────────────────────
  if (host === "youtube.com" || host === "m.youtube.com") {
    const id = url.searchParams.get("v");
    if (!id || !/^[A-Za-z0-9_-]{6,16}$/.test(id)) return undefined;
    return {
      iframeUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
      aspectRatio: "16 / 9",
    };
  }
  if (host === "youtu.be") {
    const id = url.pathname.slice(1).split("/")[0] ?? "";
    if (!id || !/^[A-Za-z0-9_-]{6,16}$/.test(id)) return undefined;
    return {
      iframeUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
      aspectRatio: "16 / 9",
    };
  }

  // ── Vimeo ─────────────────────────────────────────────────────────────────
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    // path: /123456789 or /video/123456789
    const parts = url.pathname.split("/").filter(Boolean);
    const id = parts.find((p) => /^\d{5,12}$/.test(p));
    if (!id) return undefined;
    return {
      iframeUrl: `https://player.vimeo.com/video/${id}?autoplay=1&title=0&byline=0`,
      aspectRatio: "16 / 9",
    };
  }

  // ── Streamable ────────────────────────────────────────────────────────────
  if (host === "streamable.com") {
    // path: /abcde  or /e/abcde
    const parts = url.pathname.split("/").filter(Boolean);
    const slug = parts[parts.length - 1] ?? "";
    if (!slug || !/^[A-Za-z0-9]{3,10}$/.test(slug) || slug === "e") return undefined;
    return {
      iframeUrl: `https://streamable.com/e/${slug}?autoplay=1`,
      aspectRatio: "16 / 9",
    };
  }

  // ── Redgifs ───────────────────────────────────────────────────────────────
  if (host === "redgifs.com") {
    // path: /watch/SLUG  (slugs can contain letters, digits, hyphens)
    const match = /\/watch\/([A-Za-z0-9][A-Za-z0-9\-_]*)/.exec(url.pathname);
    if (!match) return undefined;
    return {
      iframeUrl: `https://www.redgifs.com/ifr/${match[1]}`,
      aspectRatio: "9 / 16",
    };
  }

  // ── Twitch clips ──────────────────────────────────────────────────────────
  if (host === "clips.twitch.tv") {
    const slug = url.pathname.split("/").filter(Boolean)[0] ?? "";
    if (!slug) return undefined;
    // Twitch embed requires a parent domain; use localhost as a safe fallback for
    // the overlay (will work once running on www.reddit.com).
    return {
      iframeUrl: `https://clips.twitch.tv/embed?clip=${slug}&parent=www.reddit.com&autoplay=true`,
      aspectRatio: "16 / 9",
    };
  }

  return undefined;
}

/**
 * For Imgur gifv/mp4/gif: return a direct video URL so we can use a <video>
 * element instead of an iframe.
 */
export function imgurDirectVideo(rawUrl: string): string | undefined {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host !== "i.imgur.com" && host !== "imgur.com") return undefined;
  // Convert .gifv → .mp4 which browsers can play natively.
  const path = url.pathname;
  if (/\.(gifv|gif)$/i.test(path)) {
    return `https://i.imgur.com${path.replace(/\.(gifv|gif)$/i, ".mp4")}`;
  }
  if (/\.mp4$/i.test(path)) {
    return `https://i.imgur.com${path}`;
  }
  return undefined;
}
