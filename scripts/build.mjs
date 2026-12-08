import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";
import { buildVerifier } from "./build-verifier.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const extension = join(root, "extension");
const output = join(root, "dist");
await mkdir(output, { recursive: true });
// Wrangler publishes everything under dist. Refuse stray files from older builds.
const vendor = {
  "wallets.js": "@wallet-standard/app/lib/esm/wallets.js",
  "wallets-LICENSE.txt": "@wallet-standard/app/LICENSE",
  "solana.js": "@solana/web3.js/lib/index.iife.min.js",
  "solana-LICENSE.txt": "@solana/web3.js/LICENSE"
};
const allowed = new Set(["verify/fill_verifier.wasm","downloads/predict-anywhere-chrome.zip", ...Object.keys(vendor).map(name => "vendor/" + name)]);
for (const item of await readdir(join(root, "public"), {recursive:true, withFileTypes:true})) {
  if (item.isFile()) allowed.add(relative(join(root,"public"),join(item.parentPath,item.name)).split(sep).join("/"));
}
for (const item of await readdir(output, {recursive:true, withFileTypes:true})) {
  const name = relative(output,join(item.parentPath,item.name)).split(sep).join("/");
  if (item.isSymbolicLink() || (item.isFile() && !allowed.has(name))) throw new Error("Review unexpected publish output: " + name);
}
await buildVerifier(root, output);
await cp(join(root, "public"), output, { recursive: true });
const mast = await readFile(join(root,"templates/mast.html"),"utf8");
const installDialog = await readFile(join(root,"templates/install.html"),"utf8");
for (const page of ["index.html","demo/index.html"]) {
  const path = join(output,page);
  const html = await readFile(path,"utf8");
  await writeFile(path,html.replace("<!-- include:mast -->",mast).replace("<!-- include:install -->",installDialog));
}
await mkdir(join(output, "vendor"), { recursive: true });
for (const [name, path] of Object.entries(vendor)) await cp(join(root, "node_modules", path), join(output, "vendor", name));
const archive = {};
for (const item of await readdir(extension, { recursive: true, withFileTypes: true })) {
  if (!item.isFile()) continue;
  const source = join(item.parentPath, item.name);
  const name = relative(extension, source).split(sep).join("/");
  if (!/^(?:[\w-]+\.(?:js|html|css)|manifest\.json|icons\/[\w-]+\.png|fill-guide\/[\w-]+\.webp)$/.test(name)) {
    throw new Error("Unrecognized extension asset: " + name);
  }
  archive[name] = await readFile(source);
}
const manifest = JSON.parse(archive["manifest.json"].toString("utf8"));
const entries = [manifest.background.service_worker, manifest.side_panel.default_path, ...manifest.content_scripts.flatMap(item => item.js), ...Object.values(manifest.icons ?? {})];
for (const entry of entries) if (!archive[entry]) throw new Error("Missing extension asset: " + entry);
await mkdir(join(output, "downloads"), { recursive: true });
await writeFile(join(output, "downloads/predict-anywhere-chrome.zip"), zipSync(archive, { level: 8, mtime: new Date(2026, 11, 1) }));
console.log("Prepared static site and Chrome extension (" + Object.keys(archive).length + " files).");

