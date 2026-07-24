/**
 * Reads and writes the versioned preferences object through chrome.storage.local.
 * Writes are debounced to avoid churn while the user drags the density slider.
 * Falls back to in-memory storage when chrome.storage is unavailable (tests).
 */
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type GallerySettings,
} from "./settings-schema.js";
import { debounce } from "../shared/hash.js";
import { log } from "../shared/logging.js";

const STORAGE_KEY = "rmg.settings.v1";

type ChangeListener = (settings: GallerySettings) => void;

export class SettingsRepository {
  private cache: GallerySettings = { ...DEFAULT_SETTINGS };
  private listeners = new Set<ChangeListener>();
  private memoryFallback: Record<string, unknown> | null = null;
  private readonly flushWrite: ReturnType<typeof debounce<[GallerySettings]>>;

  constructor(private readonly debounceMs = 300) {
    this.flushWrite = debounce((settings: GallerySettings) => {
      void this.persist(settings);
    }, this.debounceMs);
  }

  private hasChromeStorage(): boolean {
    return (
      typeof chrome !== "undefined" &&
      !!chrome.storage &&
      !!chrome.storage.local
    );
  }

  /** Load settings from storage, applying defaults for any invalid fields. */
  async load(): Promise<GallerySettings> {
    if (!this.hasChromeStorage()) {
      this.cache = normalizeSettings(this.memoryFallback?.[STORAGE_KEY]);
      return this.cache;
    }
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      this.cache = normalizeSettings(result[STORAGE_KEY]);
    } catch (err) {
      log.warn("settings load failed, using defaults");
      this.cache = { ...DEFAULT_SETTINGS };
    }
    return this.cache;
  }

  get(): GallerySettings {
    return this.cache;
  }

  /** Apply a partial update, notify listeners immediately, persist (debounced). */
  update(patch: Partial<GallerySettings>): GallerySettings {
    const next = normalizeSettings({ ...this.cache, ...patch });
    this.cache = next;
    this.notify();
    this.flushWrite(next);
    return next;
  }

  onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Force any pending debounced write to complete (used on teardown). */
  flush(): void {
    this.flushWrite.flush();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.cache);
      } catch (err) {
        log.warn("settings listener error");
      }
    }
  }

  private async persist(settings: GallerySettings): Promise<void> {
    if (!this.hasChromeStorage()) {
      this.memoryFallback = { [STORAGE_KEY]: settings };
      return;
    }
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: settings });
    } catch (err) {
      log.warn("settings persist failed");
    }
  }
}
