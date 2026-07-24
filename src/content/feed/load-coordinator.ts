/**
 * Load coordinator. Cooperates with Reddit's *native* feed loader — it never
 * paginates via any Reddit API. It triggers loading by clicking a visible native
 * continuation control or gently scrolling the underlying document, then waits for
 * observable progress. Strictly single-flight with bounded retries and a session
 * safety cap.
 *
 * State machine (spec §11.2):
 *   idle → requesting → waiting-for-reddit → processing → { idle | exhausted |
 *   recoverable-error | stopped }
 */
import type { PostStore } from "./post-store.js";
import type { CleanupRegistry } from "../shared/cleanup.js";
import { log } from "../shared/logging.js";

export type LoadState =
  | "idle"
  | "requesting"
  | "waiting-for-reddit"
  | "processing"
  | "exhausted"
  | "recoverable-error"
  | "stopped";

export type LoadOutcome =
  | "progress"
  | "no-progress"
  | "exhausted"
  | "capped"
  | "stopped"
  | "busy";

export interface LoadCoordinatorConfig {
  quiescenceMs: number;
  attemptTimeoutMs: number;
  maxRetriesWithoutProgress: number;
  pollIntervalMs: number;
}

export const DEFAULT_LOAD_CONFIG: LoadCoordinatorConfig = {
  quiescenceMs: 700,
  attemptTimeoutMs: 10_000,
  maxRetriesWithoutProgress: 3,
  pollIntervalMs: 300,
};

const CONTINUATION_TEXT_RE = /\b(view more|see more|load more|show more|next|retry|try again)\b/i;

export interface LoadCoordinatorDeps {
  store: PostStore;
  cleanup: CleanupRegistry;
  /** Scrolls the underlying Reddit document toward its bottom to trigger loading. */
  scrollUnderlyingToBottom: () => void;
  /** Returns the underlying document scroll height. */
  getDocumentHeight: () => number;
  /** Finds a visible native continuation control, if any. */
  findContinuationControl?: () => HTMLElement | null;
  onStateChange?: (state: LoadState) => void;
}

export class LoadCoordinator {
  private state: LoadState = "idle";
  private retriesWithoutProgress = 0;
  private inFlight = false;
  private stopped = false;
  private lastScrollTarget = 1;

  constructor(
    private readonly deps: LoadCoordinatorDeps,
    private readonly config: LoadCoordinatorConfig = DEFAULT_LOAD_CONFIG,
  ) {}

  getState(): LoadState {
    return this.state;
  }

  private setState(state: LoadState): void {
    if (this.state === state) return;
    this.state = state;
    this.deps.onStateChange?.(state);
  }

  /**
   * Request one native load attempt. Resolves with an outcome. Concurrent calls
   * while an attempt is running return "busy" immediately (single-flight).
   */
  async requestMore(): Promise<LoadOutcome> {
    if (this.stopped) return "stopped";
    if (this.inFlight) return "busy";
    if (this.state === "exhausted") return "exhausted";
    if (this.deps.store.isFull) {
      this.setState("exhausted");
      return "capped";
    }

    this.inFlight = true;
    try {
      return await this.runAttempt();
    } finally {
      this.inFlight = false;
    }
  }

  private async runAttempt(): Promise<LoadOutcome> {
    const startCount = this.deps.store.size;
    const startHeight = this.deps.getDocumentHeight();

    this.setState("requesting");

    // Prefer a native continuation control; otherwise scroll.
    const control = this.deps.findContinuationControl?.() ?? null;
    if (control) {
      log.debug("clicking native continuation control");
      control.click();
    } else {
      this.triggerScroll();
    }

    this.setState("waiting-for-reddit");
    const progressed = await this.waitForProgress(startCount, startHeight);

    if (this.stopped) return "stopped";

    this.setState("processing");
    // Short quiescence window to let the observer normalize new nodes.
    await this.delay(this.config.quiescenceMs);

    if (this.stopped) return "stopped";

    const gained = this.deps.store.size - startCount;
    if (gained > 0) {
      this.retriesWithoutProgress = 0;
      this.setState(this.deps.store.isFull ? "exhausted" : "idle");
      return this.deps.store.isFull ? "capped" : "progress";
    }

    // No new posts. Height growth counts as a partial/native-state signal but not
    // as real progress unless posts eventually appear.
    this.retriesWithoutProgress += 1;
    if (this.retriesWithoutProgress >= this.config.maxRetriesWithoutProgress) {
      this.setState("exhausted");
      return "exhausted";
    }
    this.setState(progressed ? "idle" : "recoverable-error");
    return "no-progress";
  }

  private triggerScroll(): void {
    // Vary the scroll target slightly each retry to dislodge a stuck loader.
    this.lastScrollTarget = this.lastScrollTarget === 1 ? 0.92 : 1;
    this.deps.scrollUnderlyingToBottom();
  }

  /**
   * Wait until the store grows, the document height increases meaningfully, or the
   * attempt times out. Uses a bounded interval only for the duration of the
   * attempt (not continuous background polling).
   */
  private waitForProgress(startCount: number, startHeight: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        clearInterval(interval);
        clearTimeout(timeout);
        unsubscribe();
        resolve(value);
      };

      const unsubscribe = this.deps.store.subscribe((change) => {
        if (change.added.length > 0) finish(true);
      });

      const interval = setInterval(() => {
        if (this.stopped) return finish(false);
        if (this.deps.store.size > startCount) return finish(true);
        const height = this.deps.getDocumentHeight();
        if (height > startHeight + 200) return finish(true);
      }, this.config.pollIntervalMs);

      const timeout = setTimeout(
        () => finish(this.deps.store.size > startCount),
        this.config.attemptTimeoutMs,
      );

      // Ensure teardown clears these even if never settled.
      this.deps.cleanup.add(() => {
        clearInterval(interval);
        clearTimeout(timeout);
        unsubscribe();
      });
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const id = setTimeout(resolve, ms);
      this.deps.cleanup.add(() => clearTimeout(id));
    });
  }

  /** Reset route-specific state on navigation without tearing down the instance. */
  resetForRoute(): void {
    this.retriesWithoutProgress = 0;
    this.stopped = false;
    this.setState("idle");
  }

  stop(): void {
    this.stopped = true;
    this.setState("stopped");
  }
}
