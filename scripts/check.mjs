import { readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
for (const folder of ["extension", "public", "worker", "scripts", "tests"]) {
  for (const file of await readdir(folder)) {
    if (!/\.m?js$/.test(file)) continue;
    const run = spawnSync(process.execPath, ["--check", join(folder, file)], {stdio:"inherit"});
    if (run.status !== 0) process.exit(1);
  }
}
JSON.parse(await readFile("wrangler.jsonc", "utf8"));
JSON.parse(await readFile("extension/manifest.json", "utf8"));
console.log("JavaScript syntax and manifests verified.");

