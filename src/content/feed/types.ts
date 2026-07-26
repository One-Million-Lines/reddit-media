/**
 * Core normalized data model shared across the adapter, store, and UI.
 * See specification §9.3.
 */

export type MediaKind =
  | "image"
  | "animated-image"
  | "gallery"
  | "reddit-video"
  | "external-video"
  | "external-link"
  | "unsupported";

export interface MediaAsset {
  id: string;
  kind: MediaKind;
  /** Primary displayable/playable source; may be undefined for link-only cards. */
  url?: string;
  thumbnailUrl?: string;
  posterUrl?: string;
  /** Precomputed iframe embed URL for external video hosts (YouTube, Vimeo, etc.). */
  embedUrl?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  mimeType?: string;
  sourceHost?: string;
  /** True when the browser can play/render `url` directly in the overlay. */
  playable: boolean;
  /** For galleries: individual slide sources in display order. */
  items?: MediaAsset[];
}

export type ExtractionCompleteness = "complete" | "partial";

export interface NormalizedPost {
  key: string;
  postId?: string;
  permalink: string;
  canonicalUrl?: string;
  title: string;
  subreddit?: string;
  author?: string;
  score?: number;
  commentCount?: number;
  createdAt?: string;
  isNsfw: boolean;
  isSpoiler: boolean;
  isPromoted: boolean;
  media: MediaAsset[];
  extractionCompleteness: ExtractionCompleteness;
  sourceIndex: number;
  firstSeenAt: number;
}

/** Whether a post exposes at least one image-type asset. */
export function hasImage(post: NormalizedPost): boolean {
  return post.media.some(
    (m) => m.kind === "image" || m.kind === "animated-image" || m.kind === "gallery",
  );
}

/** Whether a post exposes at least one video-type asset. */
export function hasVideo(post: NormalizedPost): boolean {
  return post.media.some(
    (m) => m.kind === "reddit-video" || m.kind === "external-video",
  );
}

/** Whether a post has any renderable media — images, GIFs, galleries, or videos.
 *  Excludes text posts (no media), pure external links, and unsupported kinds. */
export function hasDisplayableMedia(post: NormalizedPost): boolean {
  return post.media.some(
    (m) =>
      m.kind === "image" ||
      m.kind === "animated-image" ||
      m.kind === "gallery" ||
      m.kind === "reddit-video" ||
      m.kind === "external-video",
  );
}
