/**
 * Static SVG path data for icon-only controls. These are constant strings, never
 * derived from page content, and are rendered via the safe svgIcon() helper.
 * Sourced from generic geometric shapes (no third-party icon set assets).
 */
export const ICON = {
  close: ["M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z"],
  settings: [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
    "M19.4 13a7.9 7.9 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.9 7.9 0 0 0-1.7-1L15 3H9l-.3 2.6a7.9 7.9 0 0 0-1.7 1l-2.4-1-2 3.4L2.6 11a7.9 7.9 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1L9 21h6l.3-2.6c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4-2-1.6z",
  ],
  image: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v7l4-4 3 3 3-3 3 3V7H5zm3 1.5A1.5 1.5 0 1 1 8 11a1.5 1.5 0 0 1 0-2.5z"],
  video: ["M4 6h11a1 1 0 0 1 1 1v3.2l4-2.4v8.4l-4-2.4V17a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"],
  gallery: ["M8 3h13v13H8V3zm2 2v9h9V5h-9zM3 8h2v11h11v2H3V8z"],
  play: ["M8 5v14l11-7z"],
  external: ["M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14V3zM5 5h5v2H7v10h10v-3h2v5H5V5z"],
  zoomIn: ["M10 4a6 6 0 1 0 3.4 10.9l5 5 1.4-1.4-5-5A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm-1 1v2H7v2h2v2h2v-2h2V9h-2V7H9z"],
  zoomOut: ["M10 4a6 6 0 1 0 3.4 10.9l5 5 1.4-1.4-5-5A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM7 9h6v2H7V9z"],
  reset: ["M12 5V2L8 6l4 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"],
  prev: ["M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"],
  next: ["M8.6 7.4 10 6l6 6-6 6-1.4-1.4L13.2 12z"],
  eye: ["M12 5c-5 0-9 4.5-10 7 1 2.5 5 7 10 7s9-4.5 10-7c-1-2.5-5-7-10-7zm0 2c3.6 0 6.8 3 7.8 5-1 2-4.2 5-7.8 5s-6.8-3-7.8-5c1-2 4.2-5 7.8-5zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  info: ["M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2zm0 2a8 8 0 1 1 0 16A8 8 0 0 1 12 4zm0 3a1.25 1.25 0 1 0 0 2.5A1.25 1.25 0 0 0 12 7zm-1 4v6h2v-6h-2z"],
} as const;
