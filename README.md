# Reddit Media Gallery

A privacy-first Chrome extension (Manifest V3) that overlays a fast, responsive
media gallery on top of the **current** Reddit subreddit or user feed. It collects
images, galleries, and videos **only from what Reddit has already rendered in the
page** — no Reddit API, no `.json` endpoints, no OAuth, no backend, no tracking.

> Neutral working name. This project is an independent implementation and is not
> affiliated with, endorsed by, or derived from Reddit or any similar product.

## Highlights

- **Toolbar-activated** — runs only when you click the extension icon (uses the
  `activeTab` gesture-based permission). It never runs automatically.
- **Minimal permissions** — exactly `activeTab`, `scripting`, `storage`. No host
  permissions, no `tabs`, no `cookies`, no `<all_urls>`.
- **Local only** — everything happens in the current tab. No network requests are
  made by the extension; feed data lives in memory and is cleared on close.
- **Works on subreddits and user pages** — plus home/popular/all and search feeds.
- **Responsive masonry gallery** with image / video / both filtering, source and
  optional score/comments sorting, and adjustable density & column width.
- **Lightbox** with keyboard navigation, image zoom & pan, native video controls,
  gallery slide counter, focus trap, and focus restoration.
- **Robust feed handling** — deduplication, lazy-load merging, mutation
  observation, DOM-virtualization survival, and cooperative infinite loading that
  triggers Reddit's own native feed loader (bounded, single-flight, capped).
- **Shadow DOM isolation** so the overlay never restyles or mutates Reddit's page.
- **Light/dark theme**, reduced-motion support, and WCAG-minded accessibility.

## Project layout

```
src/
  manifest.ts                 # typed MV3 manifest → dist/manifest.json
  background/service-worker.ts # toolbar click → URL allow-list → inject content.js
  content/
    bootstrap.ts              # single-instance guard + Shadow DOM host + start
    app-controller.ts         # session lifecycle, feed location, route changes
    route-monitor.ts          # SPA route detection (no history patching)
    reddit/                   # DOM adapter: feed locator, extractors, selectors
    feed/                     # post store, feed observer, load coordinator, types
    ui/                       # overlay, toolbar, grid, card, lightbox, status, css
    settings/                 # versioned settings schema + storage repository
    shared/                   # url policy, cleanup registry, dom/logging helpers
scripts/                      # build (esbuild), icon generator, clean, zip
tests/                        # unit, DOM fixture, and integration tests (vitest)
```

## Requirements

- Node.js 20+ (developed on Node 25).
- Google Chrome 109+ (justified by the APIs used).

## Setup & build

```bash
npm ci --include=dev        # install dev dependencies (esbuild, typescript, vitest, jsdom)
npm run build      # generate icons + bundle → dist/ (loadable unpacked extension)
```

Other scripts:

```bash
npm run typecheck  # strict TypeScript check (also used as `npm run lint`)
npm test           # run the full vitest suite
npm run verify     # typecheck + test + build
npm run watch      # rebuild on change (dev bundle with sourcemaps)
npm run package    # build + create release/reddit-media-gallery.zip
npm run release -- patch   # bump package + extension version, then build + zip
npm run release -- 1.2.3   # set an exact version, then build + zip
```

## Version bump / release

The extension version is kept in sync across:

- `package.json`
- `package-lock.json`
- `src/version.ts` (used by the manifest and About panel)

Use one of:

```bash
npm run release -- patch
npm run release -- minor
npm run release -- major
npm run release -- 1.2.3
```

Each command bumps the version, then runs the full packaged build so you get:

- `dist/` — updated unpacked extension
- `release/reddit-media-gallery.zip` — updated release archive

## Load the unpacked extension in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the `dist/` folder.
5. Navigate to a subreddit (e.g. `https://www.reddit.com/r/pics/`) or a user
   profile (e.g. `https://www.reddit.com/user/<name>/`).
6. Click the **Reddit Media Gallery** toolbar icon to open the overlay.
   Click it again (or the ✕) to close.

> After a full page reload you may need to click the toolbar icon again. This is
> an intentional consequence of the minimal, gesture-based `activeTab` model.

## How it works (short version)

1. The **service worker** listens for the toolbar click, verifies the active tab
   is an allow-listed HTTPS Reddit host (rejecting lookalikes), and injects the
   bundled content script with `chrome.scripting`.
2. The **content script** mounts an isolated Shadow DOM overlay and locates the
   feed using layered, defensive heuristics (custom-element names, permalink
   structure, and a scored fallback — not brittle CSS class names).
3. A **feed observer** scans rendered posts and watches for added/changed nodes,
   capturing normalized data before Reddit virtualizes old cards away.
4. A **load coordinator** cooperates with Reddit's native feed loader by clicking
   a visible "load more" control or gently scrolling the underlying document,
   then waits for observable progress — single-flight, bounded retries, capped.
5. The **gallery UI** renders a masonry grid and a full-featured lightbox.

See `ARCHITECTURE.md` for details, `PRIVACY.md` for the privacy statement, and
`MANUAL_TESTS.md` for the manual smoke checklist.

## What this extension deliberately does **not** do

No Reddit login/OAuth, voting/commenting/saving, Data API or `.json`/GraphQL
calls, background-tab scraping, downloads, favorites/watchlists, cross-device
sync, cloud storage, analytics, or telemetry. It also does not attempt to bypass
age gates, quarantines, private communities, or paywalls, and it will not
reconstruct protected/streamed external video.

## License

MIT — see `LICENSE`.
