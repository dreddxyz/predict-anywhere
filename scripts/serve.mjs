import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../worker/index.mjs";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
// Serve the same global asset headers that Cloudflare reads in production.
const assetHeaders = Object.fromEntries((await readFile(new URL("../public/_headers",import.meta.url),"utf8")).trim().split(/\r?\n/).slice(1).map(line=>{
  const split=line.indexOf(":");
  return [line.slice(0,split).trim(),line.slice(split+1).trim()];
}));
const types = { ".wasm":"application/wasm", ".json":"application/json", ".html":"text/html; charset=utf-8", ".css":"text/css", ".js":"text/javascript", ".mjs":"text/javascript", ".svg":"image/svg+xml", ".webp":"image/webp", ".png":"image/png", ".woff2":"font/woff2", ".zip":"application/zip", ".mp4":"video/mp4", ".txt":"text/plain; charset=utf-8" };
const assets = {
  async fetch(request) {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    const file = resolve(dist, "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname));
    if (!file.startsWith(resolve(dist) + sep) || pathname.includes("\\") || pathname === "/_headers") return new Response(null, {status:404});
    try {
      return new Response(await readFile(file), {headers:{...assetHeaders,"content-type": types[extname(file)] ?? "application/octet-stream", "x-content-type-options":"nosniff"}});
    } catch { return new Response("File not found", {status:404}); }
  }
};
export function startServer(port = 4173) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      const client=new AbortController();
      res.once("close",()=>{if (!res.writableEnded) client.abort();});
      const response = await worker.fetch(new Request(url, {method:req.method,signal:client.signal}), {ASSETS:assets, JUPITER_API_KEY:process.env.JUPITER_API_KEY,SOLANA_READ_RPC_URL:process.env.SOLANA_READ_RPC_URL});
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(req.method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(400).end("Invalid request"); }
  });
  return new Promise((accept, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => accept(server));
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await readFile(join(dist, "index.html"));
  const server = await startServer(Number(process.env.PORT ?? 4173));
  console.log("Predict Anywhere at http://127.0.0.1:" + server.address().port);
}

