import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

for (const dir of ["dist", "dist-zip"]) {
  await rm(resolve(root, dir), { recursive: true, force: true });
}
console.log("cleaned dist/ dist-zip/");
