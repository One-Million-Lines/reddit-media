/**
 * Packages each built target directory into a store-ready ZIP.
 * Creates dist-zip/{name}-{browser}-{version}.zip with a SHA-256 sidecar.
 *
 * Run after `npm run build`:
 *   node scripts/zip.mjs
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const distZip = resolve(root, "dist-zip");
const ALL_TARGETS = ["chrome", "edge", "firefox"];

async function main() {
  const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  const version = pkg.version;

  await mkdir(distZip, { recursive: true });
  console.log(`\n▶ Packaging reddit-media v${version}`);

  for (const target of ALL_TARGETS) {
    const srcDir = resolve(dist, target);
    if (!existsSync(srcDir)) {
      console.warn(`  ⚠ dist/${target}/ not found — skipping (run build first)`);
      continue;
    }

    const zipName = `reddit-media-${target}-${version}.zip`;
    const zipPath = resolve(distZip, zipName);

    await rm(zipPath, { force: true });
    await run("zip", ["-r", "-9", zipPath, "."], { cwd: srcDir });

    const hash = createHash("sha256").update(await readFile(zipPath)).digest("hex");
    await writeFile(resolve(distZip, `${zipName}.sha256.txt`), `${hash}  ${zipName}\n`);

    console.log(`  ✓ dist-zip/${zipName}`);
  }

  console.log("\n✅ Packaging complete.\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
