/**
 * Media extraction. Given a post element, produces normalized MediaAsset entries
 * using only what the rendered DOM already exposes. Never fetches, never calls a
 * Reddit endpoint, never reconstructs streamed video.
 *
 * Extraction priority (spec §9.5):
 *   1. Media elements / links inside the post.
 *   2. Stable semantic attributes on Reddit custom elements.
 *   3. currentSrc.
 *   4. Highest srcset candidate.
 *   5. src / poster / direct media anchor.
 *   6. Visible thumbnail + external source link.
 */
import type { MediaAsset, MediaKind } from "../feed/types.js";
import {
  validateMediaUrl,
  pickBestFromSrcset,
  stripTrackingParams,
  hostOf,
} from "./media-url.js";
import {
  REDDIT_IMAGE_HOSTS,
  REDDIT_VIDEO_HOSTS,
  EXTERNAL_VIDEO_HOSTS,
  ANIMATED_IMAGE_HOSTS,
  SHREDDIT_POST_ATTRS,
  POST_TYPE,
} from "./selectors.js";
import { buildEmbedInfo, imgurDirectVideo } from "./embed-url.js";
import { hashString } from "../shared/hash.js";

export interface MediaExtractionResult {
  media: MediaAsset[];
  completeness: "complete" | "partial";
}

let assetCounter = 0;
function assetId(seed: string): string {
  return `a${(assetCounter++).toString(36)}_${hashString(seed).slice(0, 6)}`;
}

function bestImageSource(img: HTMLImageElement, base: string): string | undefined {
  // currentSrc reflects what the browser actually chose.
  const current = validateMediaUrl(img.currentSrc || undefined, { base });
  const fromSrcset = pickBestFromSrcset(img.getAttribute("srcset"), base);
  const fromSrc = validateMediaUrl(img.getAttribute("src") || undefined, { base });
  // Prefer explicit large srcset pick, then currentSrc, then src.
  const chosen = fromSrcset ?? current ?? fromSrc;
  return chosen ? stripTrackingParams(chosen) : undefined;
}

function classifyImageKind(url: string): MediaKind {
  const host = hostOf(url) ?? "";
  if (ANIMATED_IMAGE_HOSTS.has(host) || /\.gif(\?|$)/i.test(url)) {
    return "animated-image";
  }
  return "image";
}

function makeImageAsset(url: string, opts?: Partial<MediaAsset>): MediaAsset {
  return {
    id: assetId(url),
    kind: classifyImageKind(url),
    url,
    playable: true,
    ...(hostOf(url) ? { sourceHost: hostOf(url) } : {}),
    ...opts,
  };
}

/** Extract every gallery slide represented in the rendered DOM, in order. */
function extractGallery(post: Element, base: string): MediaExtractionResult | null {
  const carousel =
    post.querySelector("gallery-carousel") ||
    post.querySelector('[data-testid="gallery-carousel"]') ||
    post.querySelector('ul[aria-label*="allery" i]');
  if (!carousel) return null;

  const slides: MediaAsset[] = [];
  const seen = new Set<string>();
  const imgs = carousel.querySelectorAll("img");
  for (const img of imgs) {
    const url = bestImageSource(img as HTMLImageElement, base);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const asset = makeImageAsset(url);
    const w = Number(img.getAttribute("width"));
    const h = Number(img.getAttribute("height"));
    if (Number.isFinite(w) && w > 0) asset.width = w;
    if (Number.isFinite(h) && h > 0) asset.height = h;
    slides.push(asset);
  }
  if (slides.length === 0) return null;

  // Reddit may report a total slide count while only rendering the first few.
  const declaredTotal = readDeclaredSlideCount(carousel);
  const complete =
    declaredTotal == null || slides.length >= declaredTotal ? "complete" : "partial";

  const gallery: MediaAsset = {
    id: assetId(slides.map((s) => s.url).join("|")),
    kind: "gallery",
    url: slides[0]!.url,
    thumbnailUrl: slides[0]!.url,
    playable: false,
    items: slides,
  };
  return { media: [gallery], completeness: complete };
}

function readDeclaredSlideCount(carousel: Element): number | null {
  // Look for an "N / M" style counter or an attribute exposing total items.
  const attr =
    carousel.getAttribute("total-items") ||
    carousel.getAttribute("data-total") ||
    carousel.getAttribute("aria-setsize");
  if (attr) {
    const n = Number(attr);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const counter = carousel.querySelector('[aria-label*="of" i], [class*="counter" i]');
  if (counter?.textContent) {
    const m = /(\d+)\s*(?:\/|of)\s*(\d+)/i.exec(counter.textContent);
    if (m) return Number(m[2]);
  }
  return null;
}

/**
 * Find a video element, looking inside open shadow roots one level deep.
 * Reddit's shreddit-player custom element uses an open shadow DOM and places
 * the actual <video> inside it. `querySelector("video")` on the host only finds
 * elements in the light DOM.
 */
function findVideo(root: Element): HTMLVideoElement | null {
  const direct = root.querySelector("video");
  if (direct) return direct as HTMLVideoElement;
  for (const child of root.querySelectorAll("*")) {
    const sh = (child as HTMLElement & { shadowRoot?: ShadowRoot | null }).shadowRoot;
    if (sh) {
      const v = sh.querySelector("video");
      if (v) return v as HTMLVideoElement;
    }
  }
  return null;
}

/** HLS playlists are not natively playable in Chrome — skip them. */
function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|#|$)/i.test(url);
}

/**
 * Parse the `packaged-media-json` attribute on a shreddit-player element.
 * Returns the highest-resolution direct MP4 URL, or undefined when unavailable.
 * These are the most reliably playable sources — signed direct MP4 files at
 * packaged-media.redd.it that Chrome can play without HLS support.
 */
function extractPackagedMp4(player: Element, base: string): string | undefined {
  const json = player.getAttribute("packaged-media-json");
  if (!json) return undefined;
  try {
    type Permutation = {
      source?: {
        url?: string;
        dimensions?: { width?: number; height?: number };
      };
    };
    const data = JSON.parse(json) as {
      playbackMp4s?: { permutations?: Permutation[] };
    };
    const perms = data.playbackMp4s?.permutations;
    if (!perms?.length) return undefined;
    // Sort by pixel area descending — pick the highest resolution.
    const sorted = [...perms].sort((a, b) => {
      const aArea =
        (a.source?.dimensions?.width ?? 0) * (a.source?.dimensions?.height ?? 0);
      const bArea =
        (b.source?.dimensions?.width ?? 0) * (b.source?.dimensions?.height ?? 0);
      return bArea - aArea;
    });
    for (const perm of sorted) {
      const raw = perm.source?.url;
      if (!raw) continue;
      const url = validateMediaUrl(raw, { base });
      if (url && !isHlsUrl(url)) return url;
    }
  } catch {
    // Malformed JSON — ignore
  }
  return undefined;
}

/** Extract a Reddit-hosted video, preferring a directly playable element. */
function extractRedditVideo(post: Element, base: string): MediaAsset | null {
  // shreddit-player may be inside a shreddit-async-loader wrapper — find it
  // via both the post root and any async-loader container.
  const player =
    post.querySelector("shreddit-player") ||
    post.querySelector("shreddit-player-2") ||
    post.querySelector('[data-testid="shreddit-player"]') ||
    post.querySelector("shreddit-async-loader shreddit-player") ||
    (post.tagName?.toLowerCase() === "shreddit-async-loader"
      ? post.querySelector("shreddit-player")
      : null);

  const video = findVideo(post);

  let url: string | undefined;
  let poster: string | undefined;
  let playable = false;

  // 1. Best source: packaged MP4 URLs from the JSON attribute (highest res, direct).
  if (player) {
    const packaged = extractPackagedMp4(player, base);
    if (packaged) {
      url = packaged;
      playable = true;
    }
  }

  // 2. Fallback: the <video> element's currentSrc/src — skip HLS sources.
  if (!url && video) {
    const candidates = [
      video.currentSrc || undefined,
      video.getAttribute("src") || undefined,
    ];
    for (const raw of candidates) {
      const validated = validateMediaUrl(raw, { base, allowBlob: true });
      if (validated && !isHlsUrl(validated)) {
        url = validated;
        playable = true;
        break;
      }
    }
    // Also try any <source> elements in the video's light DOM (non-HLS only).
    if (!url) {
      const sources = video.querySelectorAll("source[src]");
      for (const source of sources) {
        const validated = validateMediaUrl(
          source.getAttribute("src") || undefined,
          { base, allowBlob: true },
        );
        if (validated && !isHlsUrl(validated)) {
          url = validated;
          playable = true;
          break;
        }
      }
    }
    poster = validateMediaUrl(video.getAttribute("poster") || undefined, { base });
  }

  // 3. Also try <source> elements in the shreddit-player light DOM (non-HLS).
  if (!url && player) {
    const sources = player.querySelectorAll("source[src]");
    for (const source of sources) {
      const validated = validateMediaUrl(
        source.getAttribute("src") || undefined,
        { base, allowBlob: true },
      );
      if (validated && !isHlsUrl(validated)) {
        url = validated;
        playable = true;
        break;
      }
    }
  }

  // 4. Poster from player attributes.
  if (!poster && player) {
    poster =
      validateMediaUrl(player.getAttribute("poster") || undefined, { base }) ??
      validateMediaUrl(player.getAttribute("preview") || undefined, { base });
  }

  // 5. `preview` attribute is often a low-res direct MP4 — use as URL fallback
  //    when nothing better was found, since it IS directly playable.
  if (!url && player) {
    const preview = validateMediaUrl(player.getAttribute("preview") || undefined, {
      base,
    });
    if (preview && !isHlsUrl(preview)) {
      url = preview;
      playable = true;
    }
  }

  if (!url && !poster) return null;

  const asset: MediaAsset = {
    id: assetId((url ?? poster ?? "") + "video"),
    kind: "reddit-video",
    playable,
    ...(url ? { url } : {}),
    ...(poster ? { posterUrl: poster, thumbnailUrl: poster } : {}),
  };
  return asset;
}

/** Best-effort thumbnail for link/external cards. */
function findThumbnail(post: Element, base: string): string | undefined {
  const img =
    post.querySelector('img[slot="thumbnail"]') ||
    post.querySelector("img[alt]") ||
    post.querySelector("img");
  if (img) {
    const url = bestImageSource(img as HTMLImageElement, base);
    if (url) return url;
  }
  return undefined;
}

/**
 * Find a thumbnail for embed posts. The `shreddit-blurred-container` puts a
 * preview image in `div[slot="blurred"]`; use that if no better source exists.
 * Even blurred images are usable as thumbnails in the card.
 * Strips the blur=N query param to request an unblurred version when possible
 * (the signature does not cover the blur param so the CDN ignores it).
 */
function findEmbedThumbnail(post: Element, base: string): string | undefined {
  // Try post-image first (it's the labeled main image, slightly cleaner).
  const postImg = post.querySelector("#post-image, img[id='post-image']");
  if (postImg) {
    const src = postImg.getAttribute("src");
    if (src) {
      const url = validateMediaUrl(src, { base });
      if (url) return stripBlur(url);
    }
  }

  const blurredDiv = post.querySelector('div[slot="blurred"]');
  if (blurredDiv) {
    // Skip the role="presentation" background image (first child) — use the
    // second img which is the actual post image.
    const imgs = blurredDiv.querySelectorAll("img[src]");
    for (const img of imgs) {
      if (img.getAttribute("role") === "presentation") continue;
      const url = validateMediaUrl(img.getAttribute("src") || undefined, { base });
      if (url) return stripBlur(url);
    }
    // Fallback: any img in the blurred div.
    const anyImg = blurredDiv.querySelector("img[src]");
    if (anyImg) {
      const url = validateMediaUrl(anyImg.getAttribute("src") || undefined, { base });
      if (url) return stripBlur(url);
    }
  }
  return findThumbnail(post, base);
}

/** Remove blur=N from preview URLs so the card shows a clearer thumbnail. */
function stripBlur(url: string): string {
  try {
    const u = new URL(url);
    if (u.searchParams.has("blur")) {
      u.searchParams.delete("blur");
      return u.toString();
    }
  } catch {
    // ignore
  }
  return url;
}

/**
 * Extract embed content from `shreddit-embed` elements. Reddit uses these for
 * external media embeds (RedGIFs, etc.) — often wrapped in a
 * `shreddit-blurred-container` for NSFW content.
 *
 * The iframe src is reliably available in the `html` attribute (present in the
 * initial HTML response). The shadow root iframe is built dynamically by JS
 * and may not exist at extraction time.
 *
 * We check both places, in this order:
 *   1. Shadow root <iframe src> — available if JS has already rendered it
 *   2. `html` attribute parsed via DOMParser — always present in initial HTML
 */
function extractShredditEmbed(post: Element, base: string): MediaAsset | null {
  // Collect likely embed holders from multiple places. In practice Reddit ships
  // these as <shreddit-embed html="...iframe..."> inside
  // <shreddit-async-loader bundlename="embed">, but the rendered iframe may be
  // created later by JS, so the html attribute is the durable signal.
  const seen = new Set<Element>();
  const candidates: Element[] = [];

  const push = (el: Element | null | undefined) => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    candidates.push(el);
  };

  // 1. Direct shreddit-embed elements.
  for (const el of post.querySelectorAll("shreddit-embed")) push(el);

  // 2. Any element carrying an `html` attribute that looks like iframe markup.
  //    This makes the detector resilient if Reddit renames the custom element.
  for (const el of post.querySelectorAll("[html]")) {
    const html = el.getAttribute("html") ?? "";
    if (/<iframe\b/i.test(html) || /&lt;iframe\b/i.test(html)) push(el);
  }

  // 3. Search inside open shadow roots of async loaders in case Reddit moves
  //    the embed element there after hydration.
  for (const loader of post.querySelectorAll("shreddit-async-loader")) {
    const sh = (loader as HTMLElement & { shadowRoot?: ShadowRoot | null }).shadowRoot;
    if (!sh) continue;
    for (const el of sh.querySelectorAll("shreddit-embed,[html]")) {
      const html = el.getAttribute("html") ?? "";
      if (el.tagName.toLowerCase() === "shreddit-embed" || /<iframe\b/i.test(html) || /&lt;iframe\b/i.test(html)) {
        push(el);
      }
    }
  }

  if (candidates.length === 0) return null;

  for (const embed of candidates) {
    let embedSrc: string | undefined;

    // Priority 1: live <iframe> inside the open shadow root (JS has rendered it).
    const shadowRoot = (embed as HTMLElement & { shadowRoot?: ShadowRoot | null }).shadowRoot;
    if (shadowRoot) {
      const iframeSrc = shadowRoot.querySelector("iframe[src]")?.getAttribute("src");
      if (iframeSrc) {
        embedSrc = validateMediaUrl(iframeSrc.trim(), { base });
      }
    }

    // Priority 2: parse the `html` attribute.
    // The browser decodes HTML entities in attribute values during HTML parsing,
    // so getAttribute("html") normally returns a decoded string like
    // `<iframe src="https://...">`. However, Reddit may also set this attribute
    // programmatically using entity-encoded text. Handle both cases:
    // decoded → no-op; encoded → decode first.
    if (!embedSrc) {
      const htmlAttr = embed.getAttribute("html");
      if (htmlAttr) {
        embedSrc = parseSrcFromHtmlAttr(htmlAttr, base);
      }
    }

    if (!embedSrc) continue;

    const thumb = findEmbedThumbnail(post, base);
    const host = hostOf(embedSrc) ?? "";

    return {
      id: assetId(embedSrc + "srembed"),
      kind: "external-video",
      url: embedSrc,
      embedUrl: embedSrc, // the iframe src IS the embed URL — pipe it to the lightbox
      playable: false,
      ...(thumb ? { thumbnailUrl: thumb, posterUrl: thumb } : {}),
      ...(host ? { sourceHost: host } : {}),
    };
  }
  return null;
}

/**
 * Robustly extract the `src` from an iframe HTML string.
 * The string may be browser-decoded (raw `<iframe src="...">`) or still
 * entity-encoded (`&lt;iframe src=&quot;...&quot;&gt;`). Handles both.
 */
function parseSrcFromHtmlAttr(htmlAttr: string, base: string): string | undefined {
  // Normalise: decode any remaining HTML entities (no-op if already decoded).
  const decoded = htmlAttr
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  // DOMParser gives us a real DOM tree — reliable even for messy attribute strings.
  try {
    const doc = new DOMParser().parseFromString(decoded, "text/html");
    const iframeSrc = doc.querySelector("iframe[src]")?.getAttribute("src");
    if (iframeSrc) return validateMediaUrl(iframeSrc.trim(), { base });
  } catch {
    // DOMParser not available in this context — fall through to regex
  }

  // Regex fallback.
  const match = /\bsrc=["']([^"'\s>]+)["']/i.exec(decoded);
  if (match?.[1]) return validateMediaUrl(match[1].trim(), { base });

  return undefined;
}

function extractExternal(
  post: Element,
  base: string,
  contentHref: string | undefined,
): MediaAsset | null {
  const href = contentHref
    ? validateMediaUrl(contentHref, { base })
    : findExternalAnchor(post, base);
  if (!href) return null;
  const host = hostOf(href) ?? "";
  const thumb = findThumbnail(post, base);

  // Try Imgur direct video (gifv/gif/mp4 → playable <video>).
  const imgurVideo = imgurDirectVideo(href);
  if (imgurVideo) {
    return {
      id: assetId(href),
      kind: "reddit-video",
      url: imgurVideo,
      playable: true,
      ...(thumb ? { thumbnailUrl: thumb, posterUrl: thumb } : {}),
      sourceHost: host,
    };
  }

  const isExternalVideo = EXTERNAL_VIDEO_HOSTS.has(host);
  const embedInfo = isExternalVideo ? buildEmbedInfo(href) : undefined;

  const asset: MediaAsset = {
    id: assetId(href),
    kind: isExternalVideo ? "external-video" : "external-link",
    url: href,
    playable: false,
    ...(embedInfo ? { embedUrl: embedInfo.iframeUrl } : {}),
    ...(thumb ? { thumbnailUrl: thumb, posterUrl: thumb } : {}),
    ...(host ? { sourceHost: host } : {}),
  };
  return asset;
}

function findExternalAnchor(post: Element, base: string): string | undefined {
  const anchors = post.querySelectorAll("a[href]");
  for (const a of anchors) {
    const raw = a.getAttribute("href") ?? "";
    if (raw.includes("/comments/") || raw.startsWith("#")) continue;
    const url = validateMediaUrl(raw, { base });
    if (!url) continue;
    const host = hostOf(url) ?? "";
    if (host.endsWith("reddit.com")) continue;
    return url;
  }
  return undefined;
}

/** Extract standalone single images not inside a gallery. */
function extractSingleImages(post: Element, base: string): MediaAsset[] {
  const out: MediaAsset[] = [];
  const seen = new Set<string>();
  const imgs = post.querySelectorAll(
    'img[src*="i.redd.it"], img[src*="preview.redd.it"], img[srcset], zoomable-img img, img[alt]',
  );
  for (const img of imgs) {
    if ((img as HTMLElement).closest("gallery-carousel")) continue;
    const url = bestImageSource(img as HTMLImageElement, base);
    if (!url || seen.has(url)) continue;
    const host = hostOf(url) ?? "";
    // Skip tiny avatars / community icons.
    if (host === "styles.redditmedia.com" || host === "www.redditstatic.com") continue;
    seen.add(url);
    out.push(makeImageAsset(url));
  }
  return out;
}

/**
 * Extract all media from a post element. `postTypeHint` comes from the
 * shreddit-post `post-type` attribute when available and steers the strategy,
 * but every branch falls back gracefully.
 */
export function extractMedia(post: Element, base: string): MediaExtractionResult {
  const postTypeHint = post
    .getAttribute(SHREDDIT_POST_ATTRS.postType)
    ?.toLowerCase();
  const contentHref =
    post.getAttribute(SHREDDIT_POST_ATTRS.contentHref) || undefined;
  const domain =
    (post.getAttribute(SHREDDIT_POST_ATTRS.domain) ?? "").toLowerCase();

  // 0. shreddit-embed (RedGIFs, external iframes inside blurred containers).
  //    Check this first because these posts often have postTypeHint="link" and
  //    the raw iframe HTML is the most precise signal available.
  const shredditEmbed = extractShredditEmbed(post, base);
  if (shredditEmbed) return { media: [shredditEmbed], completeness: "complete" };

  // -1. Direct domain-based embed fallback using root element attributes.
  //     shreddit-post carries domain="redgifs.com" / domain="youtube.com" etc.
  //     directly on itself. Use this when no raw embed HTML was found.
  if (contentHref && domain && EXTERNAL_VIDEO_HOSTS.has(domain)) {
    const url = validateMediaUrl(contentHref, { base });
    if (url) {
      const imgurVideo = imgurDirectVideo(url);
      if (imgurVideo) {
        const thumb = findEmbedThumbnail(post, base);
        return {
          media: [{
            id: assetId(imgurVideo + "domain"),
            kind: "reddit-video",
            url: imgurVideo,
            playable: true,
            ...(thumb ? { thumbnailUrl: thumb, posterUrl: thumb } : {}),
            sourceHost: domain,
          }],
          completeness: "complete",
        };
      }
      const embedInfo = buildEmbedInfo(url);
      const thumb = findEmbedThumbnail(post, base);
      return {
        media: [{
          id: assetId(url + "domain"),
          kind: "external-video",
          url,
          playable: false,
          ...(embedInfo ? { embedUrl: embedInfo.iframeUrl } : {}),
          ...(thumb ? { thumbnailUrl: thumb, posterUrl: thumb } : {}),
          sourceHost: domain,
        }],
        completeness: "complete",
      };
    }
  }

  // 1. Gallery.
  if (postTypeHint === POST_TYPE.gallery || post.querySelector("gallery-carousel")) {
    const gallery = extractGallery(post, base);
    if (gallery) return gallery;
  }

  // 2. Reddit-hosted video / gif-video.
  if (
    postTypeHint === POST_TYPE.video ||
    postTypeHint === POST_TYPE.gifvideo ||
    (contentHref && REDDIT_VIDEO_HOSTS.has(hostOf(contentHref) ?? ""))
  ) {
    const video = extractRedditVideo(post, base);
    if (video) return { media: [video], completeness: "complete" };
    // Fall through to thumbnail/external if no usable player.
  }

  // 3. Single image (or animated image).
  if (
    postTypeHint === POST_TYPE.image ||
    postTypeHint === POST_TYPE.gif ||
    (contentHref && REDDIT_IMAGE_HOSTS.has(hostOf(contentHref) ?? ""))
  ) {
    const direct = contentHref ? validateMediaUrl(contentHref, { base }) : undefined;
    const previews = extractSingleImages(post, base);
    if (direct) {
      // Prefer the direct (typically full-resolution) source as primary and keep
      // a rendered preview as the thumbnail. This yields exactly one asset.
      const primary = makeImageAsset(stripTrackingParams(direct));
      const preview = previews.find((m) => m.url !== primary.url);
      if (preview?.url) primary.thumbnailUrl = preview.url;
      return { media: [primary], completeness: "complete" };
    }
    if (previews.length > 0) {
      return { media: [previews[0]!], completeness: "complete" };
    }
  }

  // 4. External link/video with thumbnail.
  const external = extractExternal(post, base, contentHref);
  if (external) return { media: [external], completeness: "complete" };

  // 5. Any embedded video we may have missed.
  const anyVideo = extractRedditVideo(post, base);
  if (anyVideo) return { media: [anyVideo], completeness: "complete" };

  // 6. Any standalone image we may have missed.
  const anyImages = extractSingleImages(post, base);
  if (anyImages.length > 0) return { media: anyImages, completeness: "complete" };

  // Nothing displayable.
  return { media: [], completeness: "complete" };
}
