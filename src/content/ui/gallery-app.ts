/**
 * Gallery application. Wires the toolbar, grid, lightbox, settings, post store,
 * and load coordinator together. Holds only view state; the feed data lives in
 * the store. All observers/listeners register with the shared cleanup registry.
 */
import type { PostStore, StoreChange } from "../feed/post-store.js";
import type { LoadCoordinator, LoadState } from "../feed/load-coordinator.js";
import type { SettingsRepository } from "../settings/settings-repository.js";
import type { GallerySettings } from "../settings/settings-schema.js";
import type { NormalizedPost } from "../feed/types.js";
import { CleanupRegistry } from "../shared/cleanup.js";
import { debounce } from "../shared/hash.js";
import { el, clear } from "../shared/dom.js";
import { t } from "../shared/i18n.js";
import { GalleryToolbar } from "./gallery-toolbar.js";
import { MediaGrid } from "./media-grid.js";
import { Lightbox, buildViews } from "./lightbox.js";
import { AboutPanel } from "./about-panel.js";
import { renderStatus, type StatusKind } from "./status-view.js";

/** Minimum visible posts before we stop proactively loading more batches. */
const MIN_VISIBLE_BUFFER = 15;
/**
 * If more than this many collected posts produce nothing that matches the
 * current filter, assume the feed won't yield more matching content and stop
 * automatic loading. The user can still trigger a manual retry.
 */
const MAX_NON_MATCHING_TO_COLLECT = 300;

export interface GalleryAppDeps {
  store: PostStore;
  settings: SettingsRepository;
  loadCoordinator: LoadCoordinator;
  cleanup: CleanupRegistry;
  onClose: () => void;
  onRequestLoad: () => void;
}

export class GalleryApp {
  readonly root: HTMLElement;
  private toolbar: GalleryToolbar;
  private grid: MediaGrid;
  private body: HTMLElement;
  private sentinel: HTMLElement;
  private footer: HTMLElement;
  private liveRegion: HTMLElement;
  private lightbox: Lightbox | null = null;
  private aboutPanel: AboutPanel | null = null;
  private sentinelObserver: IntersectionObserver;
  private settings: GallerySettings;
  private feedReady = false;
  private overrideStatus: StatusKind | null = null;
  private renderScheduled = false;
  private feedKind: "subreddit" | "user" | "other" = "other";

  constructor(private readonly deps: GalleryAppDeps) {
    this.settings = deps.settings.get();

    this.root = el("div", { className: "rmg-root" });
    this.root.setAttribute("aria-label", t("rootAriaLabel"));

    this.toolbar = new GalleryToolbar(this.settings, {
      onFilter: (filter) => this.applyAndRender({ mediaFilter: filter }),
      onSort: (sort) => this.applyAndRender({ sortMode: sort }),
      onDensity: (density) => this.applyAndRender({ density }),
      onColumnWidth: (width) => this.applyColumnWidth(width),
      onToggleTheme: () => this.cycleTheme(),
      onAbout: () => this.toggleAbout(),
      onClose: () => this.deps.onClose(),
    });

    this.body = el("div", { className: "rmg-body", tabIndex: -1 });
    this.grid = new MediaGrid(
      this.body,
      {
        onOpen: (key) => this.openLightbox(key),
        onOpenPost: (permalink) => this.openPost(permalink),
      },
      this.deps.cleanup,
    );
    this.sentinel = el("div", { className: "rmg-sentinel" });
    this.footer = el("div", { className: "rmg-footer" });
    this.liveRegion = el("div", { className: "rmg-live", role: "status" });
    this.liveRegion.setAttribute("aria-live", "polite");

    this.body.append(this.grid.element, this.sentinel, this.footer);
    this.root.append(this.toolbar.element, this.body, this.liveRegion);

    this.grid.setFilter(this.settings.mediaFilter);
    this.grid.setSort(this.settings.sortMode);
    this.applyVisualSettings();

    // Store subscription (batched to a single rAF).
    const unsub = this.deps.store.subscribe(() => this.scheduleRender());
    this.deps.cleanup.add(unsub);

    // Debounced settings persistence handled by repository; keep local cache fresh.
    const offSettings = this.deps.settings.onChange((s) => {
      this.settings = s;
    });
    this.deps.cleanup.add(offSettings);

    // Sentinel-driven native loading.
    this.sentinelObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) this.maybeLoad();
      },
      { root: this.body, rootMargin: "800px 0px" },
    );
    this.sentinelObserver.observe(this.sentinel);
    this.deps.cleanup.addObserver(this.sentinelObserver);

    // Paint the initial (loading) state immediately so the shell is never blank.
    this.renderNow();
  }

  setFeedContext(kind: "subreddit" | "user" | "other", label: string): void {
    this.feedKind = kind;
    this.grid.setFeedKind(kind);
    this.toolbar.setTitle(label);
  }

  /** @deprecated Use setFeedContext instead. */
  setTitle(label: string): void {
    this.toolbar.setTitle(label);
  }

  /** Called once the feed root is located and the initial scan has begun. */
  markFeedReady(): void {
    this.feedReady = true;
    this.overrideStatus = null;
    this.scheduleRender();
  }

  showStatusOverride(kind: StatusKind): void {
    this.overrideStatus = kind;
    this.scheduleRender();
  }

  private applyAndRender(patch: Partial<GallerySettings>): void {
    this.settings = this.deps.settings.update(patch);
    if (patch.mediaFilter) this.grid.setFilter(patch.mediaFilter);
    if (patch.sortMode) this.grid.setSort(patch.sortMode);
    if (patch.density) this.applyVisualSettings();
    this.renderNow();
  }

  private applyColumnWidth = debounce((width: number) => {
    this.settings = this.deps.settings.update({ targetColumnWidth: width });
    this.root.style.setProperty("--rmg-col-width", `${width}px`);
  }, 120);

  private cycleTheme(): void {
    const order: GallerySettings["theme"][] = ["system", "light", "dark"];
    const idx = order.indexOf(this.settings.theme);
    const next = order[(idx + 1) % order.length]!;
    this.settings = this.deps.settings.update({ theme: next });
    this.applyVisualSettings();
    this.announce(t("themeAnnouncement", themeLabel(next)));
  }

  private applyVisualSettings(): void {
    this.root.dataset.density = this.settings.density;
    this.root.style.setProperty("--rmg-col-width", `${this.settings.targetColumnWidth}px`);
    this.root.dataset.theme = this.resolveTheme();
  }

  private resolveTheme(): "light" | "dark" {
    if (this.settings.theme === "light") return "light";
    if (this.settings.theme === "dark") return "dark";
    // system: follow the OS/Reddit preference.
    const prefersLight =
      typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches;
    return prefersLight ? "light" : "dark";
  }

  private scheduleRender(): void {
    if (this.renderScheduled) return;
    this.renderScheduled = true;
    requestAnimationFrame(() => {
      this.renderScheduled = false;
      this.renderNow();
    });
  }

  private renderNow(): void {
    const all = this.deps.store.all();
    const shown = this.grid.render(all);
    this.toolbar.setCount(shown, this.deps.store.size);

    // Keep the lightbox view list in sync when new posts are loaded so the
    // "next" arrow can reach them without reopening the lightbox.
    if (this.lightbox?.isOpen) {
      this.lightbox.updateViews(buildViews(this.grid.visiblePosts));
    }

    // Choose what to display in the body when there is nothing to show.
    if (this.overrideStatus) {
      this.showBodyStatus(this.overrideStatus);
      return;
    }
    this.grid.element.style.display = "";
    if (shown === 0) {
      if (!this.feedReady || this.deps.store.size === 0) {
        this.showBodyStatus(this.feedReady ? "scanning" : "loading");
      } else {
        this.showBodyStatus("no-media");
      }
    } else {
      this.updateFooter();
    }

    // IntersectionObserver only fires when the sentinel *changes* between
    // visible/invisible — it won't re-fire if the sentinel is already in view
    // after a batch loads. This happens when few posts match the active filter
    // (e.g. "Videos" with lots of text posts collected). Proactively keep
    // loading until there is a reasonable buffer of visible content.
    //
    // BUT: stop if we've already collected MAX_NON_MATCHING_TO_COLLECT posts that
    // don't match — the feed probably won't yield more matching content.
    if (this.feedReady && shown < MIN_VISIBLE_BUFFER && !this.deps.store.isFull) {
      const nonMatching = this.deps.store.size - shown;
      if (nonMatching < MAX_NON_MATCHING_TO_COLLECT) {
        this.proactiveLoadIfIdle();
      }
    }
  }

  private showBodyStatus(kind: StatusKind): void {
    this.grid.element.style.display = "none";
    clear(this.footer);
    const action =
      kind === "no-media" || kind === "load-failed"
        ? { label: t("loadMore"), onClick: () => this.deps.onRequestLoad() }
        : undefined;
    renderStatus(this.footer, kind, action);
  }

  private updateFooter(): void {
    const state = this.deps.loadCoordinator.getState();
    clear(this.footer);
    if (this.deps.store.hitLimit || this.deps.store.isFull) {
      renderStatus(this.footer, "cap-reached");
      return;
    }
    if (state === "exhausted") {
      renderStatus(this.footer, "end-of-feed");
      return;
    }
    if (state === "recoverable-error") {
      renderStatus(this.footer, "load-failed", {
        label: t("retry"),
        onClick: () => this.deps.onRequestLoad(),
      });
      return;
    }
    // Loading / idle: subtle footer.
    const loading = state === "requesting" || state === "waiting-for-reddit" || state === "processing";
    const foot = el("div", { className: "rmg-footer", role: "status" });
    if (loading) {
      foot.appendChild(el("span", { className: "rmg-spinner" }));
      foot.appendChild(document.createTextNode(` ${t("footerLoadingMoreReddit")}`));
    } else {
      foot.appendChild(document.createTextNode(t("footerScrollForMore")));
    }
    clear(this.footer);
    this.footer.replaceWith(foot);
    this.footer = foot;
  }

  onLoadStateChange(state: LoadState): void {
    if (state === "waiting-for-reddit") this.announce(t("liveLoadingMorePosts"));
    if (state === "exhausted") this.announce(t("liveEndOfFeed"));
    this.scheduleRender();
  }

  private maybeLoad(): void {
    if (!this.feedReady) return;
    if (this.deps.store.isFull) return;
    const state = this.deps.loadCoordinator.getState();
    if (state === "exhausted" || state === "stopped") return;
    this.deps.onRequestLoad();
  }

  /**
   * Proactively request another load when visible count is low.
   * Debounced so rapid re-renders don't spam the coordinator.
   */
  private readonly proactiveLoadIfIdle = debounce(() => {
    const state = this.deps.loadCoordinator.getState();
    // Only fire when genuinely idle — the coordinator's single-flight guard
    // will reject duplicates if already in-flight.
    if (state === "idle" || state === "recoverable-error") {
      this.maybeLoad();
    }
  }, 400);

  private toggleAbout(): void {
    if (this.aboutPanel?.isOpen) {
      this.aboutPanel.close();
      return;
    }
    this.aboutPanel?.destroy();
    this.aboutPanel = new AboutPanel(this.root, () => {
      this.aboutPanel = null;
    });
    this.aboutPanel.open();
  }

  private announce(text: string): void {
    this.liveRegion.textContent = text;
  }

  private openPost(permalink: string): void {
    window.open(permalink, "_blank", "noopener,noreferrer");
  }

  private openLightbox(key: string): void {
    const posts = this.grid.visiblePosts;
    const views = buildViews(posts);
    const startIndex = views.findIndex((v) => v.postKey === key);
    if (startIndex < 0) return;
    this.lightbox?.destroy();
    this.lightbox = new Lightbox(this.root, {
      muteVideos: this.settings.muteVideos,
      reducedMotion:
        this.settings.reducedMotionOverride ??
        (typeof matchMedia === "function" &&
          matchMedia("(prefers-reduced-motion: reduce)").matches),
      feedKind: this.feedKind,
      onNearEnd: () => this.deps.onRequestLoad(),
      onOpenPost: (permalink) => this.openPost(permalink),
      onClose: (returnKey) => this.restoreFocus(returnKey),
    });
    this.lightbox.open(views, startIndex, key);
  }

  private restoreFocus(key: string): void {
    this.lightbox = null;
    const card = this.grid.element.querySelector<HTMLElement>(`[data-key="${cssEscape(key)}"]`);
    card?.focus();
  }

  /** Reset route-specific view state without tearing down the instance. */
  resetForRoute(kind: "subreddit" | "user" | "other", label: string): void {
    this.lightbox?.close();
    this.grid.clear();
    this.feedReady = false;
    this.overrideStatus = null;
    this.setFeedContext(kind, label);
    this.renderNow();
  }

  focusInitial(): void {
    this.body.focus();
  }

  destroy(): void {
    this.lightbox?.destroy();
    this.lightbox = null;
    this.aboutPanel?.destroy();
    this.aboutPanel = null;
    this.grid.clear();
    this.root.remove();
  }
}

/** Minimal CSS.escape fallback for attribute selectors (keys are already safe). */
function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, "\\$&");
}

function themeLabel(theme: GallerySettings["theme"]): string {
  if (theme === "light") return t("themeLight");
  if (theme === "dark") return t("themeDark");
  return t("themeSystem");
}
