import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, extname } from "node:path";
import { unzipSync } from "fflate";

const base = new URL("https://predict-anywhere.don-rail-a217ad.workers.dev");
const remote = process.argv.includes("--links");
const ignore = new Set([".git",".wrangler","node_modules","artifacts"]);
const patterns = /-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-proj-)[a-zA-Z0-9_]{20,}|AKIA[A-Z0-9]{16}|(?:API_KEY|PRIVATE_KEY|SECRET|ACCESS_TOKEN)\s*=\s*['"]?[A-Za-z0-9/+_-]{18,}/;
const links = new Set();
const fragments = new Set();
let checked = 0;
async function scan(dir) {
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    if(ignore.has(entry.name)) continue;
    const file=join(dir,entry.name);
    if(entry.isDirectory()) { await scan(file); continue; }
    assert.ok(!/^(\.env(\..+)?|\.dev\.vars|.*\.pem|.*\.key)$/.test(entry.name) || entry.name === ".env.example","Review sensitive filename: " + file);
    if (![".md",".html",".mjs",".js",".css",".yaml",".json",".jsonc",".ts",".example"].includes(extname(file))) continue;
    const body=await readFile(file,"utf8");
    assert.ok(!patterns.test(body),"Review possible credential in " + file);
    checked++;
    if (!remote || file.startsWith("dist") || entry.name === "FINAL_READINESS_REPORT.md") continue;
    if (extname(file) === ".md") {
      for (const m of body.matchAll(/\]\((https:\/\/[^)\s]+)\)/g)) links.add(m[1]);
    }
    if ([join("public","index.html"),join("templates","mast.html"),join("templates","install.html"),join("public","demo.js")].includes(file)) {
      for (const m of body.matchAll(/(?:href|src)="((?:https:\/\/|\/|#)[^"]+)"/g)) {
        if (m[1].startsWith("#")) fragments.add(m[1].slice(1));
        else links.add(new URL(m[1],base).href);
      }
    }
  }
}
await scan(".");
const zip=unzipSync(await readFile("dist/downloads/predict-anywhere-chrome.zip"));
for(const [file, bytes] of Object.entries(zip)) {
  assert.ok(!patterns.test(new TextDecoder().decode(bytes)),"Review possible credential in ZIP " + file);
  assert.deepEqual(Buffer.from(bytes), await readFile(join("extension",file)));
  if (file.startsWith("fill-guide/")) {
    assert.deepEqual(Buffer.from(bytes), await readFile(join("public/assets",file)));
  }
}
const markup=(await Promise.all(["public/index.html","templates/mast.html","templates/install.html","public/demo.js"].map(f=>readFile(f,"utf8")))).join("\n");
for(const id of fragments) assert.ok(markup.includes('id="'+id+'"'),"Missing section " + id);
console.log("Scanned " + checked + " project text files and compared " + Object.keys(zip).length + " packaged files.");
if(remote) {
  const urls=[...links];
  let failures=0;
  async function next() {
    while(urls.length) {
      const url=urls.shift();
      try {
        const response=await fetch(url,{headers:{"user-agent":"PredictAnywhere-ReleaseAudit/1.0"},signal:AbortSignal.timeout(20000)});
        await response.body?.cancel();
        console.log(response.status,url);
        if(!response.ok) failures++;
      } catch {console.log("FAILED",url); failures++;}
    }
  }
  await Promise.all([next(),next(),next()]);
  console.log("Public links:",links.size,"unverified:",failures);
  if(failures) process.exitCode=1;
}

