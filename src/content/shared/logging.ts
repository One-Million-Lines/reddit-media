/**
 * Development-only logging. In production builds the `__DEV__` flag is replaced
 * with `false` by esbuild, so these calls become dead code and are tree-shaken.
 * No log includes page content or media URLs — only structural, non-sensitive text.
 */
declare const __DEV__: boolean;

const PREFIX = "[RMG]";

export const log = {
  debug(...args: unknown[]): void {
    if (__DEV__) console.debug(PREFIX, ...args);
  },
  info(...args: unknown[]): void {
    if (__DEV__) console.info(PREFIX, ...args);
  },
  warn(...args: unknown[]): void {
    if (__DEV__) console.warn(PREFIX, ...args);
  },
  error(...args: unknown[]): void {
    // Errors are surfaced even in production, but callers must pass only
    // structural messages, never page content or signed URLs.
    console.error(PREFIX, ...args);
  },
};
