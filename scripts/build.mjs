/**
 * Cross-browser build for Reddit Media Gallery.
 *
 * Strategy: compile the extension JS once (runtime chrome.* API calls work
 * uniformly across Chrome, Edge and Firefox MV3), then assemble a per-target
 * output directory whose only difference is the generated manifest.json.
 *
 * Usage:
 *   node scripts/build.mjs                    # same as --target=all
 *   node scripts/build.mjs --target=chrome
 *   node scripts/build.mjs --target=firefox
 *   node scripts/build.mjs --target=all
 *   node scripts/build.mjs --target=chrome --watch --dev
 */
import { build as esbuild, context as esbuildContext } from "esbuild";
import { cp, mkdir, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ALL_TARGETS = ["chrome", "edge", "firefox"];

const args = process.argv.slice(2);
const has = (flag) => args.includes(`--${flag}`);
const getArg = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=").slice(1).join("=") : undefined;
};

const dev = has("dev");
const watch = has("watch");
const targetArg = getArg("target") ?? "all";

if (targetArg !== "all" && !ALL_TARGETS.includes(targetArg)) {
  console.error(`Unknown target "${targetArg}". Use chrome | edge | firefox | all.`);
  process.exit(1);
}

const targets = targetArg === "all" ? ALL_TARGETS : [targetArg];

/** Bundle src/manifest.ts to ESM in memory, then import it. */
async function loadManifest(target) {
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
  if (typeof mod.buildManifest === "function") return mod.buildManifest(target);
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

function makeConfigs(outdir) {
  return {
    contentConfig: {
      ...shared,
      entryPoints: [resolve(root, "src/content/bootstrap.ts")],
      outfile: resolve(outdir, "content.js"),
      format: "iife",
      platform: "browser",
    },
    autoTriggerConfig: {
      ...shared,
      entryPoints: [resolve(root, "src/content/auto-trigger.ts")],
      outfile: resolve(outdir, "auto-trigger.js"),
      format: "iife",
      platform: "browser",
    },
    workerConfig: {
      ...shared,
      entryPoints: [resolve(root, "src/background/service-worker.ts")],
      outfile: resolve(outdir, "service-worker.js"),
      format: "esm",
      platform: "browser",
    },
  };
}

async function copyPublicAssets(outdir) {
  for (const dir of ["icons", "_locales"]) {
    const src = resolve(root, "public", dir);
    if (existsSync(src)) await cp(src, resolve(outdir, dir), { recursive: true });
  }
}

async function build() {
  console.log(`\n▶ Building reddit-media → ${targets.join(", ")}`);

  // 1. Compile JS once into a temporary staging dir (identical for all browsers).
  const stageDir = resolve(root, "dist", ".stage");
  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });
  const { contentConfig, autoTriggerConfig, workerConfig } = makeConfigs(stageDir);
  await Promise.all([esbuild(contentConfig), esbuild(autoTriggerConfig), esbuild(workerConfig)]);

  // 2. Assemble each target: copy compiled JS + public assets + browser manifest.
  for (const target of targets) {
    const targetDir = resolve(root, "dist", target);
    await rm(targetDir, { recursive: true, force: true });
    await mkdir(targetDir, { recursive: true });
    await cp(resolve(stageDir, "content.js"), resolve(targetDir, "content.js"));
    await cp(resolve(stageDir, "auto-trigger.js"), resolve(targetDir, "auto-trigger.js"));
    await cp(
      resolve(stageDir, "service-worker.js"),
      resolve(targetDir, "service-worker.js"),
    );
    await copyPublicAssets(targetDir);
    const manifest = await loadManifest(target);
    await writeFile(
      resolve(targetDir, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    console.log(`  ✓ ${target}: v${manifest.version} → dist/${target}/`);
  }

  // 3. Remove staging dir.
  await rm(stageDir, { recursive: true, force: true });
  console.log("\n✅ Build complete.\n");
}

async function watchBuild() {
  // Watch mode is for local dev with a single target.
  const target = targets[0];
  const targetDir = resolve(root, "dist", target);
  console.log(`\n▶ Watching reddit-media [${target}] (Ctrl+C to stop)\n`);

  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });
  await copyPublicAssets(targetDir);
  const manifest = await loadManifest(target);
  await writeFile(
    resolve(targetDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );

  const { contentConfig, autoTriggerConfig, workerConfig } = makeConfigs(targetDir);
  const c1 = await esbuildContext(contentConfig);
  const c2 = await esbuildContext(autoTriggerConfig);
  const c3 = await esbuildContext(workerConfig);
  await Promise.all([c1.watch(), c2.watch(), c3.watch()]);
  await new Promise(() => {});
}

if (watch) {
  watchBuild().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  build().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
