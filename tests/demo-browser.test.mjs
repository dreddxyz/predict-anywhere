import assert from "node:assert/strict";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const chrome = [
  process.env.CHROME_BIN,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(path => path && existsSync(path));

// Runs in a real browser inside a mobile-width frame.
async function exerciseDemo() {
  const $ = selector => document.querySelector(selector);
  const expect = (condition, name) => { if (!condition) throw new Error(name); };
  const click = selector => $(selector).click();
  const action = name => click('[data-action="' + name + '"]');
  const pick = index => { $("#pa-post-picker").selectedIndex = index; $("#pa-post-picker").dispatchEvent(new Event("change")); };
  const waitFor = async selector => {
    for (let i = 0; i < 100; i++) {
      if ($(selector)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error("Missing " + selector);
  };
  try {
    await import("/demo.js");
    expect(document.documentElement.scrollWidth <= innerWidth, "Mobile demo overflow");
    expect($(".pa-question").textContent.includes("$200"), "Initial matched post");
    expect($(".pa-post .demo-payout").textContent === "$15.63", "Inline practice payout");
    pick(2); action("analyze"); expect($(".pa-empty h3").textContent.includes("No matching"), "No match");
    pick(1); action("analyze"); expect($(".pa-question").textContent.includes("Fed"), "Second post");
    click('[data-side="NO"]');
    $("#pa-amount").value = "999"; $("#pa-amount").dispatchEvent(new Event("input", { bubbles: true }));
    action("quote"); expect($("#pa-amount-error").textContent.includes("balance"), "Balance check");
    $("#pa-amount").value = "10"; $("#pa-amount").dispatchEvent(new Event("input", { bubbles: true }));
    action("quote"); expect($(".pa-review").textContent.includes("NO at 57¢"), "Reviewed chosen side");
    action("connect"); action("reject"); expect($(".pa-receipt").textContent.includes("100 USDC"), "Rejected balance");
    action("edit"); action("quote"); action("approve"); expect($(".pa-receipt").textContent.includes("90 USDC"), "Confirmed balance");
    action("edit"); action("quote"); const now = Date.now; Date.now = () => now() + 61_000;
    action("approve"); Date.now = now; expect($(".pa-receipt").textContent.includes("expired"), "Expired quote cannot execute");
    action("quote"); expect($(".pa-review"), "Refresh expired quote");
    await import("/live-markets.js"); location.hash = "#live-markets"; $("#pa-query").value = "Solana"; $(".pa-search").requestSubmit();
    await waitFor(".pa-results a"); expect($(".pa-results a").href === "https://jup.ag/prediction/fixture", "Venue handoff");
    expect(!$(".pa-results img"), "Provider text escaped");
    expect(document.documentElement.scrollWidth <= innerWidth, "Live result overflow");
    $("#pa-query").value = "failure"; $(".pa-search").requestSubmit();
    await waitFor('.pa-results:not([aria-busy])');
    expect($(".pa-live-status").textContent.includes("busy"), "Provider error");
    parent.document.querySelector("output").textContent = "ALL INTERACTIONS PASSED";
  } catch (error) {
    parent.document.querySelector("output").textContent = error.message;
  }
}

test("Chrome can analyze, review, reject, approve, expire, and open a live-provider fixture", { skip: chrome ? false : "Set CHROME_BIN to run the browser test." }, async () => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/") {
      res.setHeader("Content-Type", "text/html");
      res.end('<!doctype html><meta charset="utf-8"><output>Running</output><iframe style="width:375px;height:850px" src="/scene"></iframe>');
    } else if (url.pathname === "/scene") {
      res.setHeader("Content-Type", "text/html");
      const practice = await readFile(new URL("../public/demo/index.html", import.meta.url), "utf8");
      const markup = practice.match(/<main id="lab"[\s\S]*?<\/main>/)[0];
      res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/demo.css"><script src="/lab-mode.js"></script><body>' + markup + '<script type="module">(' + exerciseDemo.toString() + ')()</script>');
    } else if (["/lab-mode.js", "/live-markets.js", "/demo.js", "/demo-core.mjs", "/price-history.js", "/demo.css"].includes(url.pathname)) {
      res.setHeader("Content-Type", url.pathname.endsWith(".css") ? "text/css" : "text/javascript");
      res.end(await readFile(new URL("../public" + url.pathname, import.meta.url)));
    } else if (url.pathname === "/api/markets") {
      res.setHeader("Content-Type", "application/json");
      if (url.searchParams.get("q") === "failure") res.writeHead(429).end("{}");
      else res.end(JSON.stringify({ provider: "Jupiter", markets: [{ title: 'Market <img src=x>', yesCents: 44, noCents: 58, sourceUrl: "https://jup.ag/prediction/fixture" }] }));
    } else res.writeHead(404).end();
  });
  const profile = await mkdtemp(join(tmpdir(), "predict-anywhere-demo-"));
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const { stdout } = await promisify(execFile)(chrome, [
      "--headless", "--no-first-run", "--disable-background-networking", "--disable-gpu",
      "--user-data-dir=" + profile, "--virtual-time-budget=12000", "--dump-dom",
      "http://127.0.0.1:" + server.address().port,
    ], { timeout: 35000, windowsHide: true });
    assert.match(stdout, /<output>ALL INTERACTIONS PASSED<\/output>/);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
