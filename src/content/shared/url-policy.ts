/**
 * Reddit URL allow-list policy. Shared by the service worker (activation gate)
 * and the content script. Rejects lookalike domains and non-HTTPS origins.
 *
 * The allow-list is intentionally narrow: only the canonical desktop web host.
 * old.reddit.com and mobile hosts are excluded until explicitly tested.
 */

/** Hosts we will inject into. Exact matches only — no suffix matching. */
const ALLOWED_HOSTS: ReadonlySet<string> = new Set(["www.reddit.com"]);

export interface RedditRouteInfo {
  kind: "subreddit" | "user" | "home" | "search" | "listing" | "unsupported";
  /** Human label for the overlay header, e.g. "r/pics" or "u/example". */
  label: string;
  /** Normalized identifier used to detect route changes (host + path only). */
  routeKey: string;
}

/**
 * Returns true only for HTTPS URLs whose host is an exact allow-list member.
 * Guards against `reddit.com.evil.org`, userinfo tricks, and http downgrades.
 */
export function isAllowedRedditUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl) return false;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  // Reject embedded credentials which can obscure the real host.
  if (url.username || url.password) return false;
  return ALLOWED_HOSTS.has(url.hostname.toLowerCase());
}

/** Exposed for tests and messaging. */
export function allowedHosts(): string[] {
  return [...ALLOWED_HOSTS];
}

const SUBREDDIT_RE = /^\/r\/([A-Za-z0-9_]+)(?:\/|$)/;
const USER_RE = /^\/(?:user|u)\/([A-Za-z0-9_\-]+)(?:\/|$)/;

/**
 * Classifies a Reddit URL into a route type and produces a stable route key.
 * Only host + pathname participate in the route key so query/hash changes that
 * do not swap the feed root are ignored by the route monitor.
 */
export function classifyRedditRoute(rawUrl: string): RedditRouteInfo {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { kind: "unsupported", label: "Reddit", routeKey: "unsupported" };
  }
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const routeKey = `${url.hostname}${path}`;

  // Special listing feeds must be checked before the generic subreddit pattern.
  if (path === "/r/popular" || path === "/r/all") {
    return { kind: "listing", label: path.slice(3), routeKey };
  }

  const sub = SUBREDDIT_RE.exec(path);
  if (sub) {
    return { kind: "subreddit", label: `r/${sub[1]}`, routeKey };
  }
  const user = USER_RE.exec(path);
  if (user) {
    return { kind: "user", label: `u/${user[1]}`, routeKey };
  }
  if (path === "/search" || path.endsWith("/search")) {
    return { kind: "search", label: "Search results", routeKey };
  }
  if (path === "/" || path === "/best") {
    return { kind: "home", label: "Home", routeKey };
  }
  return { kind: "listing", label: "Reddit feed", routeKey };
}
