/**
 * Application controller. Owns the lifecycle of one gallery session: mounts the
 * UI, locates the feed with bounded retries, runs the observer + load coordinator,
 * reacts to route changes, and performs complete teardown that restores the page.
 */
import { CleanupRegistry } from "./shared/cleanup.js";
import { log } from "./shared/logging.js";
import { classifyRedditRoute, type RedditRouteInfo } from "./shared/url-policy.js";
import { SettingsRepository } from "./settings/settings-repository.js";
import { PostStore, DEFAULT_MAX_POSTS } from "./feed/post-store.js";
import { FeedObserver } from "./feed/feed-observer.js";
import {
  LoadCoordinator,
  DEFAULT_LOAD_CONFIG,
  type LoadState,
} from "./feed/load-coordinator.js";
import { RedditAdapter } from "./reddit/reddit-adapter.js";
import { GalleryApp } from "./ui/gallery-app.js";
import { RouteMonitor } from "./route-monitor.js";
import { recordUsage, maybeMountReviewWidget } from "./review/review.js";

const FEED_RETRY_DELAYS_MS = [250, 500, 1000, 2000, 3000];
const CONTINUATION_TEXT_RE =
  /\b(view more|see more|load more|show more|next|retry|try again)\b/i;

export class AppController {
  private cleanup = new CleanupRegistry();
  private store = new PostStore(DEFAULT_MAX_POSTS);
  private settings = new SettingsRepository();
  private adapter = new RedditAdapter();
  private observer: FeedObserver | null = null;
  private loadCoordinator: LoadCoordinator;
  private app!: GalleryApp;
  private routeMonitor: RouteMonitor;
  private originalScroll = { x: 0, y: 0 };
  private routeChangedSinceOpen = false;
  private destroyed = false;
  private loadInFlight = false;

  constructor(private readonly mount: ShadowRoot) {
    this.loadCoordinator = new LoadCoordinator(
      {
        store: this.store,
        cleanup: this.cleanup,
        scrollUnderlyingToBottom: () => this.scrollUnderlyingToBottom(),
        getDocumentHeight: () => this.getDocumentHeight(),
        findContinuationControl: () => this.findContinuationControl(),
        onStateChange: (state) => this.onLoadStateChange(state),
      },
      DEFAULT_LOAD_CONFIG,
    );
    this.routeMonitor = new RouteMonitor(this.cleanup, (info) => this.onRouteChange(info));
  }

  async start(): Promise<void> {
    this.originalScroll = { x: window.scrollX, y: window.scrollY };
    await this.settings.load();

    this.app = new GalleryApp({
      store: this.store,
      settings: this.settings,
      loadCoordinator: this.loadCoordinator,
      cleanup: this.cleanup,
      onClose: () => this.close(),
      onRequestLoad: () => void this.requestLoad(),
    });
    this.mount.appendChild(this.app.root);

    const route = classifyRedditRoute(location.href);
    this.app.setFeedContext(toFeedKind(route.kind), route.label);
    this.app.focusInitial();

    // Escape closes when focus is inside the overlay (not in a text field).
    this.cleanup.addEventListener(this.mount as unknown as EventTarget, "keydown", (e) => {
      const ke = e as KeyboardEvent;
      const target = ke.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (ke.key === "Escape" && !typing && !this.isLightboxOpen()) {
        ke.preventDefault();
        this.close();
      }
    });

    this.routeMonitor.start();
    await this.bootstrapFeed(route);
  }

  private isLightboxOpen(): boolean {
    return !!this.mount.querySelector(".rmg-lightbox");
  }

  /** Locate the feed with bounded backoff, then begin observation. */
  private async bootstrapFeed(route: RedditRouteInfo): Promise<void> {
    if (route.kind === "unsupported") {
      this.app.showStatusOverride("unsupported");
      return;
    }
    const feedLocation = await this.locateWithRetries();
    if (this.destroyed) return;
    if (!feedLocation) {
      // Could be login/private/quarantine/age-gated or simply empty.
      this.app.showStatusOverride(
        route.kind === "subreddit" || route.kind === "user" ? "restricted" : "unsupported",
      );
      return;
    }
    this.startObserver(feedLocation.root);
    this.app.markFeedReady();
    log.debug("feed ready via", feedLocation.strategy);
    // Count a successful gallery open toward the local review prompt.
    void recordUsage().then(() => maybeMountReviewWidget()).catch(() => undefined);
  }

  private async locateWithRetries() {
    for (let attempt = 0; attempt <= FEED_RETRY_DELAYS_MS.length; attempt++) {
      const found = this.adapter.locateFeed(document);
      if (found) return found;
      const delay = FEED_RETRY_DELAYS_MS[attempt];
      if (delay == null) break;
      await this.wait(delay);
      if (this.destroyed) return null;
    }
    return null;
  }

  private startObserver(root: Element): void {
    this.observer?.stop();
    this.observer = new FeedObserver(this.adapter, this.store, this.cleanup, location.href, {
      onScanComplete: () => log.debug("initial scan complete"),
    });
    this.observer.start(root);
  }

  /** Single-flight bridge from UI intent to the load coordinator. */
  private async requestLoad(): Promise<void> {
    if (this.loadInFlight || this.destroyed) return;
    this.loadInFlight = true;
    try {
      const outcome = await this.loadCoordinator.requestMore();
      log.debug("load outcome", outcome);
    } finally {
      this.loadInFlight = false;
    }
  }

  private onLoadStateChange(state: LoadState): void {
    if (this.destroyed) return;
    this.app?.onLoadStateChange(state);
  }

  /* ---------- underlying page interaction ---------- */
  private scrollUnderlyingToBottom(): void {
    const height = this.getDocumentHeight();
    // Scroll to near-bottom first (sometimes triggers IntersectionObserver
    // watchers that Reddit uses), then to the actual bottom.
    // Dispatching a scroll event ensures any scroll-listener based loaders fire.
    window.scrollTo({ top: height * 0.85, behavior: "auto" });
    window.dispatchEvent(new Event("scroll", { bubbles: true }));
    requestAnimationFrame(() => {
      window.scrollTo({ top: this.getDocumentHeight(), behavior: "auto" });
      window.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
  }

  private getDocumentHeight(): number {
    return Math.max(
      document.documentElement.scrollHeight,
      document.body?.scrollHeight ?? 0,
    );
  }

  /** Look for a visible native "load more"/"retry" control in the page. */
  private findContinuationControl(): HTMLElement | null {
    const candidates = document.querySelectorAll<HTMLElement>(
      'button, a[role="button"], [role="button"]',
    );
    for (const elm of candidates) {
      if (elm.getRootNode() !== document) continue; // skip our shadow UI
      const text = (elm.textContent ?? "").trim();
      if (!text || text.length > 40) continue;
      if (!CONTINUATION_TEXT_RE.test(text)) continue;
      if (elm.offsetParent === null) continue; // not visible
      return elm;
    }
    return null;
  }

  /* ---------- route changes ---------- */
  private async onRouteChange(info: RedditRouteInfo): Promise<void> {
    if (this.destroyed) return;
    log.debug("route change", info.kind);
    this.routeChangedSinceOpen = true;

    // Tear down route-specific feed state; keep display preferences + instance.
    this.observer?.stop();
    this.observer = null;
    this.loadCoordinator.stop();
    this.store.clear();
    // Recreate a fresh coordinator bound to the same deps/state.
    this.loadCoordinator.resetForRoute();
    this.app.resetForRoute(toFeedKind(info.kind), info.label);

    if (info.kind === "unsupported") {
      this.app.showStatusOverride("unsupported");
      return;
    }
    // Confirm a new feed root has appeared before scanning.
    await this.bootstrapFeed(info);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const id = setTimeout(resolve, ms);
      this.cleanup.add(() => clearTimeout(id));
    });
  }

  /* ---------- teardown ---------- */
  close(): void {
    this.destroy();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.observer?.stop();
    this.loadCoordinator.stop();
    this.settings.flush();

    this.app?.destroy();
    this.cleanup.dispose();
    this.store.clear();

    // Restore original scroll position only if we stayed on the same route.
    if (!this.routeChangedSinceOpen) {
      window.scrollTo(this.originalScroll.x, this.originalScroll.y);
    }

    // Removing the host element also clears the single-instance marker.
    const host = this.mount.host as HTMLElement | null;
    host?.remove();
    log.debug("controller destroyed");
  }
}

function toFeedKind(kind: string): "subreddit" | "user" | "other" {
  if (kind === "subreddit") return "subreddit";
  if (kind === "user") return "user";
  return "other";
}
