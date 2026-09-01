/**
 * Release helper:
 *   npm run release -- 1.2.3   # set an exact version
 *   npm run release -- patch   # bump patch
 *   npm run release -- minor   # bump minor
 *   npm run release -- major   # bump major
 *
 * It bumps:
 *   - package.json version
 *   - package-lock.json top-level version fields
 *   - src/version.ts (source of truth for manifest/about panel)
 *
 * Then it builds + zips the extension so the unpacked build and release archive
 * are ready immediately after the bump.
 */
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const packageJsonPath = resolve(root, "package.json");
const packageLockPath = resolve(root, "package-lock.json");
const versionTsPath = resolve(root, "src/version.ts");

const arg = process.argv[2];

if (!arg) {
  console.error(
    "Usage: npm run release -- <patch|minor|major|x.y.z>\n" +
      "Example: npm run release -- patch",
  );
  process.exit(1);
}

const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const BUMP_KINDS = new Set(["patch", "minor", "major"]);

function parseVersion(text) {
  if (!SEMVER_RE.test(text)) {
    throw new Error(`Invalid semver: ${text}`);
  }
  const [major, minor, patch] = text.split(".").map(Number);
  return { major, minor, patch };
}

function formatVersion(version) {
  return `${version.major}.${version.minor}.${version.patch}`;
}

function nextVersion(current, mode) {
  const version = parseVersion(current);
  if (mode === "patch") return formatVersion({ ...version, patch: version.patch + 1 });
  if (mode === "minor") {
    return formatVersion({ major: version.major, minor: version.minor + 1, patch: 0 });
  }
  if (mode === "major") {
    return formatVersion({ major: version.major + 1, minor: 0, patch: 0 });
  }
  if (SEMVER_RE.test(mode)) return mode;
  throw new Error(`Unsupported bump mode: ${mode}`);
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function main() {
  const pkg = await readJson(packageJsonPath);
  if (!pkg.version || typeof pkg.version !== "string") {
    throw new Error("package.json is missing a string version field");
  }

  const current = pkg.version;
  const target = nextVersion(current, arg);

  if (current === target) {
    console.log(`Version already at ${target}; building package…`);
  } else {
    pkg.version = target;
    await writeFile(packageJsonPath, JSON.stringify(pkg, null, 2) + "\n");

    try {
      const lock = await readJson(packageLockPath);
      lock.version = target;
      if (lock.packages?.[""]) {
        lock.packages[""].version = target;
      }
      await writeFile(packageLockPath, JSON.stringify(lock, null, 2) + "\n");
    } catch {
      // package-lock is expected here, but if it disappears do not block release.
    }

    const versionTs = `/** Single source of truth for the extension/app version inside source code. */\nexport const APP_VERSION = "${target}";\n`;
    await writeFile(versionTsPath, versionTs);

    console.log(`Bumped version: ${current} -> ${target}`);
  }

  await run("npm", ["run", "build:all"], { cwd: root });
  console.log(`Release ready: v${target}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
