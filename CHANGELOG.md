# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.8] - 2026-12-18

### Fixed
- Synchronize the dependency lockfile for reproducible builds.

## [1.5.7] - 2026-12-18

### Changed
- Updated build and test dependencies: TypeScript 7.x, Vitest 5.x, esbuild, jsdom, `@types/chrome`.

## [1.5.6] - 2026-09-20

### Fixed
- **Auto-trigger reliability on background tabs and slow page loads**: opening a
  Reddit link with `?view=redditgallery` in a background tab no longer silently
  fails. The trigger is now deferred until the tab becomes active, preventing
  Chrome's JS throttling from exhausting the feed-location retry window before
  the Reddit SPA has rendered. A one-time retry is also added to recover from
  transient service-worker unavailability on initial load.

## [1.5.5] - 2026-09-14

### Added
- **Gallery links open with the gallery active**: subreddit (`r/…`) and user (`u/…`)
  links shown on media cards and in the lightbox top-bar now include
  `?view=redditgallery` when opened in a new tab, so the gallery activates
  automatically on the destination page.

## [1.5.4] - 2026-09-14

### Added
- **URL parameter trigger**: loading a Reddit page with `?view=redditgallery`
  (e.g. `https://www.reddit.com/r/pics?view=redditgallery`) now automatically
  opens the media gallery on page load — identical to clicking the toolbar button.
  Useful for bookmarks, shared links, and direct-to-gallery workflows.
