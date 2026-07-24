# Architecture — Reddit Media Gallery

This document explains the three subsystems that carry most of the design risk:
the **Reddit DOM adapter**, the **in-memory post store**, and the **native-load
state machine**. It also covers the overlay lifecycle and the security model.

## 1. Overview

```
┌─────────────────────┐   user clicks toolbar
│  service-worker.ts  │──────────────────────────────┐
│  (stateless, MV3)   │  validate URL (allow-list)    │ chrome.scripting
└─────────────────────┘                               ▼
                                        ┌───────────────────────────┐
                                        │      bootstrap.ts         │
                                        │  single-instance guard    │
                                        │  Shadow DOM host + styles │
                                        └─────────────┬─────────────┘
                                                      ▼
                                        ┌───────────────────────────┐
                                        │     app-controller.ts     │
                                        │  lifecycle orchestration  │
                                        └───┬───────────┬───────────┘
             route-monitor ◀────────────────┘           │
                                                         ▼
        ┌──────────────┐   ┌──────────────┐   ┌──────────────────┐
        │ RedditAdapter│──▶│ FeedObserver │──▶│    PostStore     │
        │  (DOM read)  │   │ (mutations)  │   │ (dedupe + merge) │
        └──────────────┘   └──────┬───────┘   └────────┬─────────┘
                                  │ progress signal     │ notifications
                                  ▼                     ▼
                        ┌──────────────────┐   ┌──────────────────┐
                        │ LoadCoordinator  │   │   GalleryApp     │
                        │ (native loading) │   │ (grid/lightbox)  │
                        └──────────────────┘   └──────────────────┘
```

Every observer, listener, timer, and animation frame is registered with a shared
`CleanupRegistry` so that closing the overlay performs a single, complete
teardown. Opening and closing repeatedly must not increase active observers or
listeners.

## 2. Reddit DOM adapter (`content/reddit/`)

Reddit's DOM is **not** a public API, so the adapter is layered and defensive.

- **`feed-locator.ts`** — finds the feed root using, in order:
  1. Explicit semantic selectors (`shreddit-feed`, `main #main-content`,
     `[role="feed"]`, …).
  2. A scored fallback that collects post candidates and computes their lowest
     common ancestor.
  3. `document.body` as a last resort.
  Generated CSS class names are never used as primary signals.

- **`selectors.ts`** — a single place for element hints (custom-element names,
  stable attributes, media host sets, promoted/non-post markers). Treating these
  as hints (not contracts) keeps breakage localized and recoverable.

- **`post-extractor.ts`** — derives the canonical permalink and post id, reads
  metadata (title, subreddit, author, score, comment count, timestamp, NSFW /
  spoiler / promoted flags), and produces a `NormalizedPost`. All text is read
  via `textContent`/attributes and normalized; it is never treated as markup.

- **`media-extractor.ts`** — extracts `MediaAsset[]` using the priority chain in
  the spec: media elements/links → semantic attributes → `currentSrc` → best
  `srcset` candidate → `src`/poster → thumbnail + external link. It classifies
  images, animated images, galleries (preserving slide order and marking
  `partial` when Reddit hasn't rendered all slides), Reddit video (playable
  source or poster-only fallback), external video, and external links.

- **`media-url.ts`** — the security gate for anything assigned to `img`/`video`.
  Only `https:` URLs pass (plus narrowly-scoped, https-backed `blob:` for visible
  video). `javascript:`, arbitrary `data:`, `file:`, and malformed URLs are
  rejected. Known tracking params are stripped without touching signatures.

The **key** for a post is: post id → normalized permalink → deterministic hash of
`title + first media URL`.

## 3. In-memory post store (`content/feed/post-store.ts`)

- A `Map<key, NormalizedPost>` plus an ordered key list.
- **Stable source order:** the store assigns a monotonic `sourceIndex` the first
  time it sees a post, so re-renders never reshuffle the gallery.
- **Deduplication & merging:** re-seeing a post merges newly available fields —
  filling missing metadata, upgrading `partial → complete`, preferring richer
  media (e.g. a poster-only video that becomes playable, or a larger gallery),
  and merging distinct gallery slides in order. `mergePosts` returns the original
  reference unchanged when nothing improved, so the UI skips needless work.
- **Bounded memory:** default cap 500 posts (hard max 1,000). At the limit the
  store stops accepting new posts (and signals `hitLimit`) instead of discarding
  early items.
- **Session only:** `clear()` releases everything on close/route change.

Stored objects are never mutated in place by UI components.

## 4. Feed observer (`content/feed/feed-observer.ts`)

- **Initial scan** is chunked across animation frames (12 posts per slice) so it
  never blocks first paint.
- **Mutation observation** watches the narrowest reliable feed ancestor with
  `childList`, `subtree`, and a small `attributeFilter` (`src`, `srcset`,
  `poster`, `href`, `content-href`). Mutations are queued and flushed on a short
  debounce; only added subtrees and known changed posts are re-processed — never
  a whole-document rescan.
- Normalized data is captured immediately and stored, so it **survives DOM
  virtualization** when Reddit removes/recycles old post nodes.

## 5. Native-load state machine (`content/feed/load-coordinator.ts`)

The extension never paginates via a Reddit API. It **triggers and observes**
Reddit's own feed loader.

States:

```
idle → requesting → waiting-for-reddit → processing
        └────────────────────────────────┴──▶ { idle | exhausted
                                                | recoverable-error | stopped }
```

Algorithm for one attempt (single-flight — concurrent calls return `busy`):

1. Record current post count and document height.
2. If a visible native continuation control ("load more"/"next"/"retry") exists,
   click it once; otherwise gently scroll the underlying document toward bottom
   (varying the target slightly on retries to dislodge a stuck loader).
3. Wait for progress: a new post in the store, a meaningful document-height
   increase, or a bounded timeout. Progress detection uses a store subscription
   plus a short bounded interval that runs **only during the attempt** (not
   continuous background polling).
4. Apply a mutation-quiescence window, then decide:
   - New posts ⇒ `progress` (reset retry counter); or `capped` if the store is
     now full.
   - No new posts ⇒ increment the no-progress counter; after the retry budget
     (default 3) transition to `exhausted`.

Named configuration constants (`DEFAULT_LOAD_CONFIG`): mutation quiescence 700 ms,
attempt timeout 10 s, max no-progress retries 3, poll interval 300 ms.

The gallery's own scroll position stays stable during native loading. On close,
the underlying page scroll position is restored **only if the route hasn't
changed**.

## 6. Overlay lifecycle & isolation (`content/ui/`, `bootstrap.ts`)

- One uniquely-named host element under `documentElement`, rendered inside an
  **open Shadow DOM**. All ids/classes/CSS custom properties are `rmg-`prefixed.
  The overlay never mutates or restyles Reddit's post nodes.
- The single-instance marker **is** the host element; a second injection finds it
  and tears the overlay down (toggle off). No state is exposed on `window`.
- **Cleanup on close** disconnects all observers, cancels timers/RAFs/pending
  loads, removes listeners, pauses & releases media, clears the store, removes the
  host, and restores the original scroll position when appropriate.

## 7. Settings (`content/settings/`)

A versioned (`schemaVersion: 1`) preferences object validated on read, with
per-field fallback to defaults, debounced writes to `chrome.storage.local`, and a
place to add future migrations. Only display preferences are persisted.

## 8. Security model

- Manifest V3, permissions limited to `activeTab`, `scripting`, `storage`; no host
  permissions.
- No `eval`, `new Function`, inline handlers, or string-to-code execution; no
  unsanitized `innerHTML` (all text via `textContent`). Verified against the built
  bundle.
- Strict URL validation before assigning any link or media source; Reddit DOM
  content is never trusted.
- The service worker is stateless and registers listeners synchronously at module
  load, per the MV3 lifecycle.
- The extension operates entirely in the isolated content-script world; it does
  not read Reddit's JavaScript variables or patch Reddit runtime functions.
