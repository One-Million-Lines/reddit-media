# Manual Test Checklist — Reddit Media Gallery

Automated unit/fixture/integration tests cover extraction, the store, the load
state machine, and lifecycle. Because `activeTab` injection depends on a real user
gesture and live Reddit markup changes over time, the following must be verified
manually in Chrome. Live Reddit checks are **smoke tests** and are not part of
deterministic CI.

## Setup

1. `npm run build`
2. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select
   `dist/`.

## A. Activation & permissions

- [ ] The extension lists **exactly** `activeTab`, `scripting`, `storage` and no
      host permissions (check `chrome://extensions` → Details).
- [ ] Clicking the toolbar icon on `https://www.reddit.com/r/pics/` opens exactly
      **one** overlay.
- [ ] Clicking the icon again (or the ✕) closes it and restores the page.
- [ ] Clicking on a non-Reddit page (e.g. `https://example.com`) does **not**
      inject an overlay (a brief `!` badge may appear).
- [ ] Clicking on a lookalike host (e.g. a page whose host is
      `reddit.com.example.org`) does **not** inject.

## B. Feeds

- [ ] **Subreddit feed** (`/r/<name>/`) shows rendered media in stable order.
- [ ] **User profile feed** (`/user/<name>/`) shows the user's posted media.
- [ ] **Search results** (`/search/?q=...`) shows media where present.
- [ ] **Home**, **popular**, and **all** feeds work.
- [ ] The header title reflects the current feed (e.g. `r/pics`, `u/<name>`).

## C. Media types

- [ ] Single images render and open full-size in the lightbox.
- [ ] Reddit galleries show a slide count and each slide is navigable with a
      counter (e.g. `2/5`); partial galleries do not falsely claim completeness.
- [ ] GIF / animated images are labeled.
- [ ] Reddit videos with a playable source play with native controls (muted by
      default); poster-only videos show an **Open post** fallback.
- [ ] External video/link cards show a thumbnail and open the Reddit post/source.
- [ ] Unsupported media does not create a broken card.

## D. Filtering, sorting, layout

- [ ] Image / Video / All filter updates the grid correctly.
- [ ] Source-order sort is stable; score and comments sorts work when data exists.
- [ ] Density toggle and column-width slider change the layout.
- [ ] No horizontal overflow at typical desktop widths.

## E. Lightbox & accessibility

- [ ] Left/Right arrows navigate; `Escape` closes; clicking the backdrop closes.
- [ ] Image zoom (buttons + mouse wheel), reset, and pan-while-zoomed work.
- [ ] Focus is trapped inside the lightbox and returns to the originating card on
      close.
- [ ] Icon-only controls have accessible labels; focus outlines are visible.
- [ ] Keyboard-only operation of the whole overlay is possible.
- [ ] With OS **reduced motion** enabled, animations are minimized.

## F. Infinite loading & resilience

- [ ] Scrolling near the end triggers Reddit to load more; new posts appear
      without duplicates.
- [ ] Loading is single-flight (no stacked native loads) and shows a spinner.
- [ ] When Reddit stops producing posts, an **End of feed** or
      **"did not load more" + Retry** state appears (not an infinite spinner).
- [ ] Reaching the session cap (default 500) shows the limit state.
- [ ] Old cards remain in the gallery even after Reddit virtualizes them out of
      the page.

## G. Navigation & cleanup

- [ ] Changing feed via Reddit's in-app navigation (no full reload) resets the
      gallery and updates the title, keeping your display preferences.
- [ ] After a full page reload, re-clicking the toolbar icon re-opens the overlay.
- [ ] Opening/closing repeatedly does not leak (observers/listeners do not grow —
      spot-check via DevTools Performance monitor / memory).
- [ ] Closing during active loading stops all work cleanly.

## H. Themes & network

- [ ] Light and dark appearance both look correct and legible.
- [ ] With DevTools **Network** open, confirm the extension itself issues **no**
      requests (media is loaded by the page's own `<img>`/`<video>` elements).

## Scale checks

- [ ] Verify smooth scrolling with roughly 100, 200, and 500 collected posts.
