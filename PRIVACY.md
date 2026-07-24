# Privacy Policy — Reddit Media Gallery

_Last updated: 2026-07-24_

Reddit Media Gallery is designed to do all of its work **locally, in your browser,
in the active tab**. It is built to collect as little as possible and to persist
almost nothing.

## What the extension does

- Runs **only** after you click its toolbar icon on a supported Reddit page
  (`https://www.reddit.com/`). It uses Chrome's gesture-based `activeTab`
  permission and does not run automatically or in the background.
- Reads media and post information that Reddit **has already rendered** into the
  page's DOM, in order to display a gallery overlay.
- Stores a small set of **display preferences** using `chrome.storage.local`.

## What the extension does NOT do

- **No network requests of its own.** It does not call the Reddit Data API,
  `.json` listing endpoints, GraphQL endpoints, or any undocumented API. It does
  not contact any server operated by the developer or any third party.
- **No accounts, login, or OAuth.** It never reads your Reddit credentials or
  cookies through extension APIs.
- **No tracking.** No analytics, telemetry, crash reporting, fingerprinting, or
  usage counters of any kind.
- **No browsing history collection.** It does not persist visited subreddit
  names, user names, post IDs, titles, permalinks, or media URLs.
- **No cloud storage or cross-device sync.**
- **No downloads, favorites, watchlists, or feed export.**

## Data that is stored (locally only)

The only data written to storage is a versioned preferences object containing:

- Media filter (images / videos / both)
- Layout density and target column width
- Theme preference (system / light / dark)
- Mute-videos preference
- Autoplay-visible-videos preference
- Sort mode
- Optional reduced-motion override

This is stored via `chrome.storage.local` and never leaves your device. You can
clear it at any time by removing the extension or clearing its storage from
`chrome://extensions`.

## Data kept only in memory

While the overlay is open, the extension keeps a normalized collection of the
current feed's posts **in memory only**. This data is:

- Never written to disk or storage.
- Cleared when you close the overlay, navigate to a different feed, or the page
  unloads.

## Permissions and why they are needed

- `activeTab` — temporary access to the current tab, granted only when you click
  the toolbar icon.
- `scripting` — to inject the bundled gallery code and styles into the page.
- `storage` — to remember your display preferences.

The extension requests **no host permissions** and none of `tabs`, `cookies`,
`identity`, `webRequest`, `history`, `downloads`, `bookmarks`, `management`,
`notifications`, or clipboard permissions.

## Contact

Because the extension performs no data collection and has no backend, there is no
personal data for us to access, export, or delete on your behalf. Manage local
preferences directly from Chrome's extension settings.
