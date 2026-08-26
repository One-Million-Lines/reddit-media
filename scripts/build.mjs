import { build as esbuild, context as esbuildContext } from "esbuild";
import { cp, mkdir, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outdir = resolve(root, "dist");

const args = new Set(process.argv.slice(2));
const dev = args.has("--dev");
const watch = args.has("--watch");

/** Load the typed manifest by bundling it to memory then importing via data URL. */
async function loadManifest() {
  const result = await esbuild({
    entryPoints: [resolve(root, "src/manifest.ts")],
    bundle: true,
    format: "esm",
    write: false,
    platform: "node",
  });
  const code = result.outputFiles[0].text;
  const mod = await import(
    "data:text/javascript;base64," + Buffer.from(code).toString("base64")
  );
  return mod.default ?? mod.manifest;
}

const shared = {
  bundle: true,
  sourcemap: dev ? "inline" : false,
  minify: !dev,
  legalComments: "none",
  target: ["chrome109"],
  logLevel: "info",
  loader: { ".css": "text" },
  define: {
    "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production"),
    __DEV__: JSON.stringify(dev),
  },
};

/** IIFE content bundle — injected as a file via chrome.scripting.executeScript. */
const contentConfig = {
  ...shared,
  entryPoints: [resolve(root, "src/content/bootstrap.ts")],
  outfile: resolve(outdir, "content.js"),
  format: "iife",
  platform: "browser",
};

/** ES module service worker. */
const workerConfig = {
  ...shared,
  entryPoints: [resolve(root, "src/background/service-worker.ts")],
  outfile: resolve(outdir, "service-worker.js"),
  format: "esm",
  platform: "browser",
};

async function writeStatic() {
  await mkdir(outdir, { recursive: true });
  const manifest = await loadManifest();
  await writeFile(
    resolve(outdir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const iconsSrc = resolve(root, "public/icons");
  if (existsSync(iconsSrc)) {
    await cp(iconsSrc, resolve(outdir, "icons"), { recursive: true });
  }
  const localesSrc = resolve(root, "public/_locales");
  if (existsSync(localesSrc)) {
    await cp(localesSrc, resolve(outdir, "_locales"), { recursive: true });
  }
}

async function run() {
  await rm(outdir, { recursive: true, force: true });
  await writeStatic();

  if (watch) {
    const c1 = await esbuildContext(contentConfig);
    const c2 = await esbuildContext(workerConfig);
    await Promise.all([c1.watch(), c2.watch()]);
    console.log("watching for changes…");
    return;
  }

  await Promise.all([esbuild(contentConfig), esbuild(workerConfig)]);
  console.log("build complete → dist/");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
