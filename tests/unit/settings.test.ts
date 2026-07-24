import { describe, it, expect } from "vitest";
import {
  normalizeSettings,
  DEFAULT_SETTINGS,
  COLUMN_WIDTH_BOUNDS,
} from "../../src/content/settings/settings-schema.js";

describe("settings validation and migration", () => {
  it("returns defaults for null/garbage input", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("nope")).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(42)).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid values and coerces invalid ones to defaults", () => {
    const result = normalizeSettings({
      schemaVersion: 1,
      mediaFilter: "videos",
      density: "invalid",
      targetColumnWidth: 9999,
      theme: "dark",
      muteVideos: "yes",
      sortMode: "score",
    });
    expect(result.mediaFilter).toBe("videos");
    expect(result.density).toBe(DEFAULT_SETTINGS.density); // invalid -> default
    expect(result.targetColumnWidth).toBe(COLUMN_WIDTH_BOUNDS.max); // clamped
    expect(result.theme).toBe("dark");
    expect(result.muteVideos).toBe(DEFAULT_SETTINGS.muteVideos); // non-bool -> default
    expect(result.sortMode).toBe("score");
  });

  it("clamps column width into range", () => {
    expect(normalizeSettings({ targetColumnWidth: 10 }).targetColumnWidth).toBe(
      COLUMN_WIDTH_BOUNDS.min,
    );
    expect(normalizeSettings({ targetColumnWidth: 100000 }).targetColumnWidth).toBe(
      COLUMN_WIDTH_BOUNDS.max,
    );
  });

  it("always upgrades schemaVersion to current", () => {
    expect(normalizeSettings({ schemaVersion: 0 }).schemaVersion).toBe(1);
  });

  it("only includes reducedMotionOverride when boolean", () => {
    expect(normalizeSettings({}).reducedMotionOverride).toBeUndefined();
    expect(normalizeSettings({ reducedMotionOverride: true }).reducedMotionOverride).toBe(
      true,
    );
  });
});
