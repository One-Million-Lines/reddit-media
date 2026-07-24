/**
 * Versioned display-preference schema. Only presentation preferences are stored —
 * never feed content, subreddit names, post IDs, titles, permalinks, or media URLs.
 */

export type MediaFilter = "images" | "videos" | "both";
export type Density = "comfortable" | "compact";
export type ThemePreference = "system" | "light" | "dark";
export type SortMode = "source" | "score" | "comments";

export interface GallerySettingsV1 {
  schemaVersion: 1;
  mediaFilter: MediaFilter;
  density: Density;
  targetColumnWidth: number;
  theme: ThemePreference;
  muteVideos: boolean;
  autoplayVisibleVideos: boolean;
  reducedMotionOverride?: boolean;
  sortMode: SortMode;
}

export type GallerySettings = GallerySettingsV1;

export const CURRENT_SCHEMA_VERSION = 1 as const;

export const DEFAULT_SETTINGS: GallerySettings = {
  schemaVersion: 1,
  mediaFilter: "both",
  density: "comfortable",
  targetColumnWidth: 280,
  theme: "system",
  muteVideos: true,
  autoplayVisibleVideos: false,
  sortMode: "source",
};

const MIN_COLUMN_WIDTH = 160;
const MAX_COLUMN_WIDTH = 520;

const MEDIA_FILTERS: MediaFilter[] = ["images", "videos", "both"];
const DENSITIES: Density[] = ["comfortable", "compact"];
const THEMES: ThemePreference[] = ["system", "light", "dark"];
const SORTS: SortMode[] = ["source", "score", "comments"];

function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return typeof value === "string" && (allowed as string[]).includes(value)
    ? (value as T)
    : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function intInRange(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * Validate and migrate an unknown persisted value into a complete settings
 * object. Unknown or future schema versions fall back to defaults for any field
 * that fails validation, so corrupt storage can never crash the app.
 */
export function normalizeSettings(raw: unknown): GallerySettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const data = raw as Record<string, unknown>;

  // Future migrations would branch on data.schemaVersion here.
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    mediaFilter: oneOf(data.mediaFilter, MEDIA_FILTERS, DEFAULT_SETTINGS.mediaFilter),
    density: oneOf(data.density, DENSITIES, DEFAULT_SETTINGS.density),
    targetColumnWidth: intInRange(
      data.targetColumnWidth,
      MIN_COLUMN_WIDTH,
      MAX_COLUMN_WIDTH,
      DEFAULT_SETTINGS.targetColumnWidth,
    ),
    theme: oneOf(data.theme, THEMES, DEFAULT_SETTINGS.theme),
    muteVideos: boolOr(data.muteVideos, DEFAULT_SETTINGS.muteVideos),
    autoplayVisibleVideos: boolOr(
      data.autoplayVisibleVideos,
      DEFAULT_SETTINGS.autoplayVisibleVideos,
    ),
    ...(typeof data.reducedMotionOverride === "boolean"
      ? { reducedMotionOverride: data.reducedMotionOverride }
      : {}),
    sortMode: oneOf(data.sortMode, SORTS, DEFAULT_SETTINGS.sortMode),
  };
}

export const COLUMN_WIDTH_BOUNDS = {
  min: MIN_COLUMN_WIDTH,
  max: MAX_COLUMN_WIDTH,
} as const;
