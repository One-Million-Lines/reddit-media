/**
 * Route monitor. Detects Reddit single-page navigations without monkey-patching
 * history.pushState/replaceState. Uses popstate, hashchange, and a low-frequency
 * URL poll (≤ 1/sec) as a safety net. Emits only when the normalized route key
 * actually changes.
 */
import { classifyRedditRoute, type RedditRouteInfo } from "./shared/url-policy.js";
import type { CleanupRegistry } from "./shared/cleanup.js";

const POLL_INTERVAL_MS = 1000;

export class RouteMonitor {
  private currentKey: string;
  private currentInfo: RedditRouteInfo;

  constructor(
    private readonly cleanup: CleanupRegistry,
    private readonly onChange: (info: RedditRouteInfo) => void,
  ) {
    this.currentInfo = classifyRedditRoute(location.href);
    this.currentKey = this.currentInfo.routeKey;
  }

  get info(): RedditRouteInfo {
    return this.currentInfo;
  }

  start(): void {
    const check = () => this.check();
    this.cleanup.addEventListener(window, "popstate", check);
    this.cleanup.addEventListener(window, "hashchange", check);
    // Lightweight poll catches pushState navigations we don't hook.
    this.cleanup.setInterval(check, POLL_INTERVAL_MS);
  }

  private check(): void {
    const info = classifyRedditRoute(location.href);
    if (info.routeKey === this.currentKey) return;
    this.currentKey = info.routeKey;
    this.currentInfo = info;
    this.onChange(info);
  }
}
