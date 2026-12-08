import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {chromium} from "playwright-core";
import {startServer} from "./serve.mjs";

const server=process.env.CHECK_ORIGIN ? undefined : await startServer(0);
const origin=process.env.CHECK_ORIGIN ?? ("http://127.0.0.1:"+server.address().port);
const executablePath=[process.env.CHROME_BIN,"C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(p=>p && existsSync(p));
const browser=await chromium.launch({executablePath});
try {
  const page=await browser.newPage();
  const observations=[];
  page.on("response",response=>{
    if (/orders\/status\/|fill-transaction|\.wasm$/.test(response.url())) observations.push([response.status(),response.url()]);
  });
  page.on("requestfailed",req=>observations.push([req.failure()?.errorText,req.url()]));
  const response=await page.goto(origin+"/demo/#live-markets");
  const csp=response.headers()["content-security-policy"] ?? "";
  assert.ok(csp.includes("'wasm-unsafe-eval'") && !csp.includes("'unsafe-eval'"));
  await page.getByText("Public Jupiter example · Verify Solana settlement",{exact:true}).click();
  const panel=page.locator("#public-fill");
  assert.ok(!observations.some(([,url])=>url.endsWith(".wasm")));
  await panel.getByRole("button",{name:"Verify fill on Solana"}).click();
  await panel.locator('[role=status]').filter({hasText:/lamports|unavailable|could not|timed out|HTTP |Unsupported|mismatch|Invalid/i}).waitFor({timeout:25000});
  console.log(await panel.innerText(),observations);
  assert.match(await panel.innerText(),/Partial fill verified/);
  console.log(await panel.locator("a").getAttribute("href"));
} finally {await browser.close();if (server) await new Promise(resolve=>server.close(resolve));}
