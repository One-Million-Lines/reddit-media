# Reddit Media Gallery — Implementation Specification for an AI Coding Agent

## 1. Mission

Build a production-ready Chrome extension that turns the media available on the current Reddit feed into a fast, responsive gallery displayed directly over the Reddit page.

The extension must:

- Work on top of the current Reddit subtopic or Reddit user page, without redirecting the user to another website.
- Be explicitly activated by the user through the Chrome toolbar action.
- Request the smallest practical set of Chrome permissions.
- Use media and posts already available through the Reddit page.
- Continue collecting posts as Reddit loads additional feed content.
- Handle infinite scrolling, DOM virtualization, duplicate posts, lazy-loaded media, and route changes.
- Avoid Reddit OAuth, Reddit API credentials, hidden JSON endpoints, remote servers, analytics, and telemetry.
- Be implemented with Manifest V3 and entirely bundled local code.

Use a neutral working name such as **Reddit Media Gallery**. Do not copy Rexplorer branding, source code, visual identity, text, or proprietary behavior.

## 2. Required working method

Before writing code:

1. Inspect the repository and identify its existing build system, conventions, tests, and extension structure.
2. Reuse existing compatible tooling where possible.
3. Produce a short implementation plan mapped to this specification.
4. Implement in small, reviewable modules.
5. Run linting, type checks, unit tests, integration tests, and a production build.
6. Report any requirement that cannot be verified, rather than silently weakening it.

Do not introduce a backend, database, user account, OAuth flow, remote configuration, analytics SDK, or unrelated framework.

## 3. Product scope

### 3.1 MVP features

The first release must include:

- Toolbar-click activation on supported Reddit pages.
- Full-page overlay rendered above Reddit.
- Responsive masonry-style gallery.
- Image, animated image, Reddit gallery, Reddit-hosted video, and externally linked media cards.
- Image/video/both filtering.
- Source-order sorting.
- Optional client-side score and comment-count sorting when those values are available.
- Configurable gallery density or column count.
- Lazy media loading.
- Infinite gallery loading driven by Reddit’s native feed.
- Deduplication by Reddit post ID or canonical permalink.
- A lightbox for images and supported videos.
- Previous/next keyboard navigation.
- Zoom and pan for images.
- Clear loading, end-of-feed, no-media, and failure states.
- Close behavior that fully removes the extension UI and restores the page.
- Local preference persistence.
- Light and dark appearance compatible with the current Reddit theme.

### 3.2 Explicitly out of scope for the MVP

Do not implement:

- Reddit login or OAuth.
- Reddit voting, commenting, saving, hiding, joining, or moderation actions.
- Calls to Reddit Data API or undocumented `.json` endpoints.
- Scraping in background tabs.
- Automatic activation on every Reddit page.
- Cross-device synchronization.
- Cloud storage.
- User tracking or telemetry.
- Downloads.
- Favorites, watchlists, creator monitoring, or feed export.
- Bypassing age gates, quarantines, private communities, deleted media, paywalls, or access restrictions.
- Downloading protected, streamed, or externally hosted video.
- Remote scripts, remotely hosted executable code, or runtime code generation.

These may be designed later as separately permissioned features, but must not be included preemptively.

## 4. Supported environment

### 4.1 Browser

- Chrome desktop.
- Manifest V3.
- Set a justified `minimum_chrome_version` based on the APIs actually used.
- Do not claim support for Edge, Brave, Firefox, Android, or iOS until tested.

### 4.2 Reddit pages

Support the current Reddit web experience on:

- `https://www.reddit.com/`
- Subreddit feeds.
- User profile post feeds.
- Reddit search result feeds.
- Home, popular, and all feeds.
- Other listing pages when they expose recognizable post containers.

The initial release may exclude `old.reddit.com` and mobile Reddit. Detect unsupported experiences and show a concise message rather than failing.

### 4.3 Single-page navigation

Reddit may update its URL and feed without a full document reload.

While the injected extension remains active:

- Detect route changes using `popstate`, `hashchange`, and a lightweight URL check.
- Never monkey-patch Reddit’s `history.pushState` or `history.replaceState`.
- When the URL changes, clear route-specific post state after confirmation that a new feed root has appeared.
- Re-scan the new feed and update the overlay title.
- Preserve user display preferences.

After a full page reload, the user may need to click the toolbar action again. This is an intentional consequence of the minimal-permission model and must be documented.

## 5. Permission model

### 5.1 Required manifest permissions

Use only:

```json
{
  "permissions": [
    "activeTab",
    "scripting",
    "storage"
  ]
}
```

Rationale:

- `activeTab`: temporary access to the current tab only after a user gesture.
- `scripting`: inject the bundled content script and stylesheet.
- `storage`: persist non-sensitive display preferences.

### 5.2 Prohibited permissions

Do not request:

- `<all_urls>`
- Persistent `host_permissions`
- `tabs`
- `cookies`
- `identity`
- `webRequest`
- `webRequestBlocking`
- `history`
- `downloads`
- `bookmarks`
- `management`
- `notifications`
- `unlimitedStorage`
- `offscreen`
- Clipboard permissions

Do not add a permission merely for convenience. If implementation appears to require another permission, stop and explain the exact feature, threat surface, and narrower alternatives before changing the manifest.

### 5.3 Activation behavior

The service worker must listen to `chrome.action.onClicked`.

On click:

1. Verify that the active tab URL has an HTTPS Reddit hostname explicitly allowed by code.
2. Reject lookalike domains such as `reddit.com.example.org`.
3. Accept `www.reddit.com`; other official Reddit hostnames require an explicit allow-list decision.
4. Inject the bundled stylesheet and entry script with `chrome.scripting`.
5. If an instance already exists in the page, toggle or focus it instead of injecting a duplicate.
6. If injection is unavailable, show a clear extension-level error.

Do not use a broad content-script match pattern in the manifest.

## 6. Privacy and compliance requirements

- All processing occurs locally in the active tab.
- No telemetry, analytics, crash reporting, fingerprinting, or usage counters.
- No backend requests.
- No Reddit credentials or cookies may be read through extension APIs.
- No browsing history may be stored.
- Do not persist visited subreddit names, user names, post IDs, titles, permalinks, or media URLs.
- Persist only settings such as layout density, filter choice, theme preference, muted-video preference, and slideshow interval.
- Keep the active feed’s normalized post collection in memory only.
- Clear session data when the overlay is closed or the document unloads.
- Do not call Reddit Data API, `.json` listing endpoints, GraphQL endpoints, or undocumented internal APIs.
- Do not attempt to bypass Reddit’s UI restrictions or content-access controls.
- Include a short privacy policy matching the actual implementation.

## 7. Architecture

### 7.1 Components

Use these logical components:

1. **Manifest and extension service worker**
   - Handles the toolbar action.
   - Validates the active URL.
   - Injects bundled code.
   - Contains no feed state.

2. **Injected bootstrap**
   - Enforces a single-instance guard.
   - Creates the overlay host.
   - Starts and stops the application.

3. **Reddit page adapter**
   - Finds the current feed root and candidate post containers.
   - Extracts normalized post and media data from the rendered DOM.
   - Avoids dependencies on a single minified class name.

4. **Feed observer**
   - Performs the initial scan.
   - Observes added and removed post nodes.
   - Captures post data before Reddit virtualizes old nodes away.

5. **Load coordinator**
   - Requests more content from Reddit’s native page behavior.
   - Tracks progress, retries, timeouts, and end-of-feed state.

6. **In-memory post store**
   - Deduplicates and merges normalized posts.
   - Maintains stable gallery order.
   - Notifies the UI in batches.

7. **Gallery UI**
   - Toolbar, filters, masonry grid, cards, status states, and lightbox.

8. **Settings repository**
   - Reads and writes a versioned preferences object through `chrome.storage.local`.

### 7.2 Technology

Prefer:

- TypeScript with strict mode.
- A small Vite-based Manifest V3 build, unless the repository already has a suitable extension build system.
- Native DOM APIs and CSS.
- No UI framework unless one already exists and materially reduces complexity.
- No runtime dependencies for tasks easily handled by the browser.

All JavaScript, CSS, icons, fonts, and other executable assets must be packaged with the extension. Do not load code from a CDN.

### 7.3 Suggested file layout

```text
src/
  manifest.ts
  background/
    service-worker.ts
  content/
    bootstrap.ts
    app-controller.ts
    route-monitor.ts
    reddit/
      reddit-adapter.ts
      feed-locator.ts
      post-extractor.ts
      media-extractor.ts
      selectors.ts
    feed/
      feed-observer.ts
      load-coordinator.ts
      post-store.ts
      types.ts
    ui/
      gallery-app.ts
      gallery-toolbar.ts
      media-grid.ts
      media-card.ts
      lightbox.ts
      status-view.ts
      styles.css
    settings/
      settings-repository.ts
      settings-schema.ts
    shared/
      url-policy.ts
      cleanup.ts
      logging.ts
tests/
  fixtures/
  unit/
  integration/
  e2e/
```

Adapt this to existing repository conventions without collapsing unrelated responsibilities into one large script.

## 8. Overlay integration

### 8.1 Isolation

- Add one uniquely named host element directly under `document.documentElement` or `document.body`.
- Render the UI inside a Shadow DOM to isolate styles.
- Use a very high, documented `z-index`.
- Do not modify, remove, or restyle Reddit post nodes.
- Use only extension-prefixed IDs, classes, attributes, events, and CSS custom properties.
- Do not expose extension state on `window`.

### 8.2 Page behavior while open

- The overlay occupies the viewport.
- The overlay has its own scroll container.
- Keep the underlying Reddit document available for controlled programmatic scrolling.
- Prevent accidental user interaction with the covered Reddit page.
- Do not permanently set body classes or styles.
- Save every page style changed by the extension and restore its exact previous value on close.
- Pause media when it leaves the viewport or when the lightbox closes.

### 8.3 Cleanup

Closing the overlay must:

- Disconnect all `MutationObserver` and `IntersectionObserver` instances.
- Cancel timers, animation frames, and pending load operations.
- Remove global event listeners.
- Pause and release media elements.
- Remove the host element.
- Restore page styles and the user’s original underlying scroll position when appropriate.
- Clear the in-memory post store.
- Remove the single-instance marker.

Opening and closing the extension repeatedly must not increase active observers or event listeners.

## 9. Reddit DOM adapter

Reddit’s DOM is not a stable public API. Build a layered, defensive adapter.

### 9.1 Feed discovery

Locate the feed using semantic and structural evidence:

- Main content landmarks.
- Repeating article/post-like elements.
- Elements containing canonical Reddit post permalinks.
- Known stable custom-element names or test IDs, when available.
- A scored fallback strategy rather than one hard-coded selector.

Do not depend primarily on generated CSS class names.

If no reliable feed is found:

- Wait briefly for client rendering.
- Retry with bounded backoff.
- Show an unsupported/no-feed state after the retry budget is exhausted.

### 9.2 Candidate post identification

A candidate should normally include a link whose normalized path contains a Reddit comments permalink such as:

```text
/r/{subreddit}/comments/{postId}/...
```

Also support equivalent profile or crosspost renderings when a stable post ID can be derived.

Reject:

- Navigation cards.
- Advertisements and promoted posts by default.
- Comment cards.
- Community recommendations.
- Duplicate wrappers around the same post.

If promoted content is later supported, it must be visibly labeled and controlled by a separate opt-in setting.

### 9.3 Normalized post model

Use a model equivalent to:

```ts
type MediaKind =
  | "image"
  | "animated-image"
  | "gallery"
  | "reddit-video"
  | "external-video"
  | "external-link"
  | "unsupported";

interface MediaAsset {
  id: string;
  kind: MediaKind;
  url?: string;
  thumbnailUrl?: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  mimeType?: string;
  sourceHost?: string;
  playable: boolean;
}

interface NormalizedPost {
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
  extractionCompleteness: "complete" | "partial";
  sourceIndex: number;
  firstSeenAt: number;
}
```

Use the Reddit post ID as the primary key. Fall back to a normalized canonical permalink. As a last resort, use a deterministic hash of permalink, title, and first media URL.

### 9.4 Text extraction

- Read visible semantic text and accessible labels.
- Normalize whitespace.
- Never copy executable markup.
- Insert extracted strings into the extension UI with `textContent`, never `innerHTML`.
- Treat missing score, author, date, and comment count as valid.
- Parse abbreviated counts such as `1.2K` only in a dedicated, tested parser.

### 9.5 Media extraction priority

Use this order:

1. Media elements and media links inside the candidate post.
2. Stable semantic attributes on Reddit custom elements.
3. `currentSrc`.
4. The highest useful candidate in `srcset`.
5. `src`, poster, or a direct media anchor.
6. A visible thumbnail plus the external source link.

For each URL:

- Resolve relative URLs against `location.href`.
- Accept only `https:` URLs, plus safe Reddit-origin `blob:` URLs already attached to visible video elements.
- Reject `javascript:`, arbitrary `data:`, extension-external executable content, and malformed URLs.
- Remove known tracking query parameters only when this does not break signatures or media delivery.
- Preserve signed URLs as in-memory values only.

### 9.6 Media types

**Single image**

- Prefer the largest already exposed usable source.
- Preserve aspect ratio.
- Keep a smaller thumbnail when available.

**Animated image**

- Detect GIF or animated WebP where possible.
- Do not autoplay dozens of animations off-screen.

**Reddit gallery**

- Extract every gallery item represented in the rendered post DOM.
- Preserve the displayed order.
- Deduplicate repeated preview/full-size URLs.
- Mark `extractionCompleteness: "partial"` when Reddit has not exposed all slides in the current DOM.
- Do not use undocumented API calls to fill missing slides.

**Reddit-hosted video**

- Reuse a safe visible source or poster exposed by the current page.
- Default to muted playback.
- Do not assume audio and video tracks can be recombined.
- If a directly playable source is unavailable, show the poster and an “Open post” action.

**External video or media host**

- Do not fetch, reverse-engineer, or scrape the third-party host.
- Use the thumbnail/poster already shown by Reddit.
- Embed only when the current DOM exposes a safe, browser-playable source.
- Otherwise open the original Reddit post or external source after an explicit user action.

**Unsupported media**

- Do not create a broken card.
- Either omit it from media-only mode or display a clearly labeled fallback card in “all” mode.

### 9.7 NSFW and spoiler handling

- Respect Reddit’s currently rendered access state.
- Do not attempt to reveal unavailable media.
- Keep NSFW and spoiler media blurred until the user explicitly reveals it in the extension session.
- Do not persist reveal choices.
- Use accessible labels and keyboard-operable reveal controls.

## 10. Feed observation and DOM virtualization

### 10.1 Initial scan

On activation:

1. Locate the feed.
2. Scan existing candidate posts in DOM order.
3. Normalize and add them to the store.
4. Render the first UI batch quickly.
5. Continue lower-priority extraction without blocking first paint.

### 10.2 Mutation observation

- Observe the narrowest reliable feed ancestor.
- Fall back to `document.body` only when necessary.
- Process only added subtrees that may contain candidate posts.
- Batch mutations in a queue using `requestAnimationFrame` or a short debounce.
- Do not rescan the entire document for every mutation.
- Capture normalized data immediately so it remains available after Reddit removes or recycles a post node.
- When existing candidate nodes change because lazy media has loaded, merge richer media data into the existing normalized post.

### 10.3 Deduplication and merging

When a known post appears again:

- Keep its original `sourceIndex`.
- Merge newly available fields.
- Prefer a complete extraction over a partial one.
- Prefer a larger valid image over a thumbnail.
- Merge distinct gallery items in stable order.
- Never duplicate a card solely because Reddit re-rendered it.

## 11. Infinite scrolling and pagination

The extension must not create its own Reddit API pagination. It must cooperate with Reddit’s native feed loader.

### 11.1 Gallery load trigger

- Place an `IntersectionObserver` sentinel near the end of the overlay gallery.
- Request more feed items when the sentinel approaches the viewport and the store has few unrendered items.
- Use a root margin large enough to prefetch before the user visibly reaches the end.
- Allow a manual “Load more” or “Retry” action.

### 11.2 Load coordinator state machine

Use explicit states:

```text
idle
requesting
waiting-for-reddit
processing
exhausted
recoverable-error
stopped
```

Only one native-load attempt may run at a time.

### 11.3 Native loading algorithm

For each load request:

1. Record:
   - Current normalized post count.
   - Current document scroll position.
   - Current document height.
   - Known native loading indicators or continuation controls.
2. Search for a visible, relevant Reddit continuation control such as “View more”, “Next”, or “Retry”.
3. If an appropriate control exists, click it once.
4. Otherwise programmatically scroll the underlying Reddit document near its current bottom.
5. Wait for one of:
   - New candidate post nodes.
   - A meaningful document-height increase.
   - A native loading-state transition.
   - A bounded timeout.
6. Let the feed observer normalize and merge new posts.
7. Return control after a short mutation-quiescence window.

The gallery’s own scroll position must remain stable during this process.

### 11.4 Retries and termination

Recommended starting values, kept in named configuration constants:

- Mutation quiescence: 500–1,000 ms.
- One attempt timeout: 8–12 seconds.
- Maximum retries without progress: 3.
- Retry delays: bounded incremental backoff.
- Maximum automatic posts per session: configurable safety cap, default 500.

A load counts as progress only when at least one new unique post is added or Reddit clearly exposes a new continuation state.

If no progress occurs:

1. Retry with a slightly different scroll target.
2. Check for a native retry/continuation control.
3. Stop after the retry budget.
4. Show either “End of feed” when exhaustion is reasonably clear or “Reddit did not load more posts” with a manual retry action when ambiguous.

Never:

- Run a tight polling loop.
- Click the same continuation control repeatedly without waiting.
- Continue loading after close.
- Automatically reload the page.
- Circumvent login, rate, private-community, quarantine, or age restrictions.

### 11.5 Page scroll restoration

Store the user’s underlying page position at activation.

During native loading, Reddit’s document position may move. On close:

- Restore the original position if the user has not navigated to a different route.
- If the route changed, do not restore a stale position from the previous feed.

### 11.6 Optional bounded preloading

Do not load the entire feed immediately.

Preload only enough to keep the gallery experience smooth. Stop preloading when:

- A healthy buffer of cards exists after the visible viewport.
- The user pauses interaction for a defined period.
- The tab becomes hidden.
- The session cap is reached.
- Reddit stops producing new content.

Resume when the gallery sentinel approaches the end and the tab is visible.

## 12. In-memory store

- Use a `Map<string, NormalizedPost>` plus a stable ordered key list.
- Batch UI notifications.
- Separate source order from filtered/sorted views.
- Never mutate stored objects from UI components.
- Add bounded memory behavior.
- Default maximum collection size: 500 posts.
- If a larger configurable limit is supported, cap it at a defensible value such as 1,000.
- When at the limit, stop native loading and show the limit status. Do not silently discard early items.

## 13. Gallery UI

### 13.1 Header

Include:

- Current feed label.
- Number of media posts collected.
- Filter: images, videos, both.
- Source-order sort.
- Optional score/comments sort when data exists.
- Density or column control.
- Loading/status indicator.
- Settings button.
- Close button.

Keep controls compact and usable at typical desktop widths.

### 13.2 Grid

- Responsive masonry-style layout.
- Stable ordering when new items arrive.
- Minimum useful card width.
- No horizontal overflow.
- Skeleton or neutral placeholder while media loads.
- Reserve dimensions to reduce layout shift.
- Render titles and metadata without covering essential media.

Use viewport virtualization or bounded rendering when necessary. At minimum:

- Lazy-load images with `loading="lazy"` plus `IntersectionObserver` where useful.
- Do not create playable video elements for all off-screen cards.
- Mount active media only near the viewport.
- Pause off-screen video and animation where technically possible.

### 13.3 Card interactions

Each supported card provides:

- Open lightbox.
- Open Reddit post in a new tab.
- Visible media-type indicator when useful.
- Subreddit/title context.
- NSFW/spoiler reveal behavior.

Opening a tab must be a direct result of user action. Use safe `noopener` behavior.

### 13.4 Lightbox

Required:

- Full-viewport modal inside the overlay.
- Previous and next controls.
- Left/right arrow navigation.
- `Escape` closes.
- Click outside closes, unless dragging/zooming.
- Image zoom with buttons, wheel/pinch where appropriate, and reset.
- Pan while zoomed.
- Native controls for supported video.
- Media counter for multi-item galleries.
- Title and “Open post” action.
- Focus trap and focus restoration.

Do not globally capture shortcuts while focus is in a text input or while the overlay is closed.

### 13.5 Empty and error states

Provide distinct states:

- No media in currently loaded posts.
- Reddit feed still loading.
- Unsupported Reddit page.
- Login/private/quarantined content unavailable.
- Native feed failed to load more.
- Session safety cap reached.
- Media failed to load.

Every recoverable state needs a clear next action.

## 14. Accessibility

- Meet WCAG 2.1 AA where practical.
- Full keyboard operation.
- Visible focus indicators.
- Semantic buttons and dialogs.
- Correct labels for icon-only controls.
- `aria-live` region for non-disruptive loading updates.
- Focus trap in the lightbox.
- Return focus to the originating card after lightbox close.
- Respect `prefers-reduced-motion`.
- Do not autoplay audible media.
- Maintain sufficient color contrast in light and dark modes.

## 15. Settings

Use a versioned object such as:

```ts
interface GallerySettingsV1 {
  schemaVersion: 1;
  mediaFilter: "images" | "videos" | "both";
  density: "comfortable" | "compact";
  targetColumnWidth: number;
  theme: "system" | "light" | "dark";
  muteVideos: boolean;
  autoplayVisibleVideos: boolean;
  reducedMotionOverride?: boolean;
}
```

Requirements:

- Validate data read from storage.
- Apply defaults for invalid or missing values.
- Support future migration by schema version.
- Debounce writes.
- Never persist feed content or browsing history.

## 16. Security requirements

- Manifest V3 only.
- No remote executable code.
- No `eval`, `new Function`, inline event handlers, or string-to-code execution.
- No unsanitized `innerHTML`.
- No secrets in source.
- Strict URL validation before assigning links or media sources.
- Never trust Reddit DOM content.
- Use `textContent` for all extracted text.
- Keep message types explicit and validate message payloads.
- Avoid a page-context script unless technically unavoidable. Prefer the isolated content-script world.
- Do not read Reddit JavaScript variables or patch Reddit runtime functions.
- Keep the service worker stateless and event-driven.
- Ensure all service-worker listeners are registered synchronously at module load.
- Do not rely on the service worker remaining alive.

## 17. Performance requirements

Targets on a modern desktop with 200 collected posts:

- Overlay shell visible within 300 ms after content-script execution.
- Existing post scan must not block the main thread for more than 50 ms at once.
- Process large scans in chunks.
- Smooth gallery scrolling near 60 fps under normal conditions.
- No continuous polling faster than one lightweight route check per second.
- Mutation processing should be debounced/batched.
- Avoid repeated parsing of unchanged post subtrees.
- At most one native load operation and one low-priority extraction batch at a time.
- No unbounded arrays, observers, media elements, or caches.

Use `PerformanceObserver` or development-only instrumentation if useful, but do not ship telemetry.

## 18. Resilience requirements

The extension must degrade gracefully when:

- Reddit changes a selector.
- A post has no title or author.
- Scores are hidden.
- Media URLs expire.
- An image returns an error.
- A video source cannot play.
- Gallery slides are only partially present.
- Reddit virtualizes old cards.
- The feed is empty.
- Reddit shows a consent, login, or error interstitial.
- The user changes route while loading.
- The tab becomes hidden.
- The extension is clicked twice.
- The overlay is closed during extraction.

Use structured internal error types. User-facing messages must be short and actionable. Detailed diagnostics may go to the console only in a development build and must not include sensitive URLs or page content.

## 19. Testing requirements

### 19.1 Unit tests

Cover:

- Reddit URL allow-list and lookalike rejection.
- Post ID and permalink normalization.
- Count parsing.
- Media URL validation.
- `srcset` candidate selection.
- Single-image extraction.
- Gallery extraction and deduplication.
- Reddit-video fallback behavior.
- External-media fallback behavior.
- NSFW/spoiler detection.
- Post merge rules.
- Stable ordering.
- Settings validation and migration.
- Load-coordinator state transitions.
- Retry and exhaustion logic.

### 19.2 DOM fixture tests

Create sanitized local HTML fixtures representing:

- Single image.
- Multiple-image gallery.
- GIF/animated image.
- Reddit video with and without a playable source.
- External video thumbnail.
- Text-only post.
- Crosspost.
- Promoted post.
- NSFW post.
- Spoiler post.
- Duplicate post wrapper.
- Lazy-loaded image update.
- Feed mutation with new posts.
- Virtualized removal of old posts.
- Unsupported/changed markup.

Fixtures must not contain real user personal data.

### 19.3 Integration tests

Verify:

- One toolbar invocation creates exactly one overlay.
- Second invocation does not duplicate it.
- Closing performs full cleanup.
- Feed mutations add cards.
- Duplicate mutations do not add duplicate cards.
- Native load requests remain single-flight.
- New feed content is collected after simulated underlying scroll.
- Retry stops after the configured budget.
- Route change resets route-specific state.
- Stored preferences are applied.

### 19.4 End-to-end extension tests

Use Playwright or another extension-capable browser harness to:

- Build and load the unpacked extension.
- Invoke it on controlled local Reddit-like fixtures where possible.
- Verify keyboard navigation, focus behavior, filtering, lightbox, and cleanup.

Because `activeTab` depends on a user gesture and browser-extension behavior, include a concise manual test checklist for Chrome.

Live Reddit tests must be smoke tests only. They must not be required for deterministic CI.

### 19.5 Manual test matrix

Test at minimum:

- Reddit home feed.
- Subreddit feed.
- Search feed.
- User profile feed.
- Light and dark themes.
- Image-heavy and video-heavy feeds.
- Slow network simulation.
- Feed with no media.
- Route changes without full reload.
- Full reload followed by reactivation.
- 100, 200, and 500 collected posts.
- Keyboard-only use.
- Reduced-motion mode.

## 20. Acceptance criteria

The work is complete only when:

1. The production manifest requests exactly `activeTab`, `scripting`, and `storage`, with no host permissions.
2. Clicking the extension on `www.reddit.com` opens one gallery overlay.
3. Clicking it on a non-Reddit or lookalike domain does not inject code.
4. Existing rendered Reddit media appears in stable source order.
5. Images, available galleries, and available Reddit videos render or show a usable fallback.
6. New posts loaded by Reddit are observed and added without duplicates.
7. Approaching the gallery end triggers a bounded, single-flight native Reddit load.
8. Loading stops cleanly at exhaustion, after repeated no-progress attempts, or at the safety cap.
9. Reddit DOM virtualization does not remove already collected cards from the gallery.
10. No Data API, `.json`, GraphQL, OAuth, backend, telemetry, or remote-code requests exist.
11. Only display preferences are persisted.
12. Closing the gallery removes all extension UI, observers, listeners, timers, and in-memory feed data.
13. Repeated open/close cycles do not leak resources or duplicate UI.
14. The lightbox is keyboard accessible and restores focus.
15. Lint, type check, tests, and production build all pass.
16. The unpacked extension can be loaded in Chrome and passes the manual smoke checklist.

## 21. Deliverables

Provide:

- Complete extension source code.
- Production Manifest V3 configuration.
- Build configuration.
- Icons in required Chrome Web Store sizes.
- Unit, fixture, integration, and end-to-end tests.
- `README.md` with setup, build, load-unpacked, and test instructions.
- `PRIVACY.md` accurately stating local processing and stored settings.
- `ARCHITECTURE.md` explaining the DOM adapter, post store, and native-load state machine.
- `MANUAL_TESTS.md`.
- A packaged build directory suitable for loading unpacked.
- A release ZIP generated from the production build.

Do not claim Chrome Web Store readiness until permissions, privacy disclosures, screenshots, descriptions, and store policies have been reviewed separately.

## 22. Implementation notes and non-negotiable decisions

- User-triggered `activeTab` injection is the chosen privacy model.
- DOM-driven feed observation is the chosen Reddit integration model.
- Reddit’s own page performs feed loading; the extension only triggers and observes it.
- No Reddit Data API access is permitted in this version.
- Partial gallery extraction is acceptable when Reddit has not rendered all gallery slides, but the UI must not falsely claim completeness.
- Broken external playback must fall back to opening the Reddit post.
- Reliability must come from layered extraction, deduplication, mutation observation, bounded retries, and graceful fallbacks—not from broader permissions.

## 23. Reference documentation

Use current official documentation during implementation:

- Chrome `activeTab`: https://developer.chrome.com/docs/extensions/develop/concepts/activeTab
- Chrome scripting API: https://developer.chrome.com/docs/extensions/reference/api/scripting
- Chrome content scripts and isolated worlds: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
- Chrome service-worker lifecycle: https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle
- Chrome permission declarations: https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions
- Reddit Data API terms: https://redditinc.com/policies/data-api-terms

If current official documentation conflicts with this specification, preserve the privacy goals and report the conflict before expanding access or scope.
