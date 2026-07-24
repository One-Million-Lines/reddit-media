declare module "*.css" {
  const css: string;
  export default css;
}

/** Replaced by esbuild at build time. */
declare const __DEV__: boolean;
