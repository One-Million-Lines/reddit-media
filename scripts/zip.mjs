/**
 * Creates a release zip from dist/ suitable for "Load unpacked" or Web Store upload.
 * Uses the system `zip` binary to avoid an archiver dependency.
 */
import { execFile } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const releaseDir = resolve(root, "release");
const args = process.argv.slice(2);

function readOutName(argv) {
  const idx = argv.indexOf("--out");
  if (idx >= 0) return argv[idx + 1];
  return undefined;
}

if (!existsSync(dist)) {
  console.error("dist/ not found — run `npm run build` first.");
  process.exit(1);
}

await mkdir(releaseDir, { recursive: true });
const outName = readOutName(args) ?? "reddit-media-gallery.zip";
if (!/^[A-Za-z0-9._-]+\.zip$/.test(outName)) {
  console.error("Invalid zip file name. Use a simple *.zip file name with no path separators.");
  process.exit(1);
}
const zipPath = resolve(releaseDir, outName);
await rm(zipPath, { force: true });

await run("zip", ["-r", "-9", zipPath, "."], { cwd: dist });
console.log(`release archive → ${zipPath}`);
