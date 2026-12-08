import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {chromium} from "playwright-core";
import {startServer} from "../scripts/serve.mjs";

const chrome = [process.env.CHROME_BIN,"C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(path=>path && existsSync(path));

test("navigation and order geometry stay stable while scripts and data arrive", {skip:!chrome,timeout:45000}, async()=>{
  const server = await startServer(0);
  const browser = await chromium.launch({executablePath:chrome,ignoreDefaultArgs:["--hide-scrollbars"]});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce"});
    const origin = "http://127.0.0.1:" + server.address().port;
    const demoScript = Promise.withResolvers(), search = Promise.withResolvers(), tradeScript = Promise.withResolvers();
    const item = {id:"POLY-123",title:"Sample contract",sourceUrl:"https://jup.ag/prediction/POLY-1",yesCents:45,noCents:55};
    await page.route("**/demo.js",async route=>{await demoScript.promise; await route.continue();});
    await page.route("**/api/markets*",async route=>{await search.promise; await route.fulfill({json:{markets:[item]}});});
    await page.route("**/trade.js",async route=>{await tradeScript.promise; await route.continue();});
    await page.route("https://api.jup.ag/**",route=>route.fulfill({status:503,json:{}}));
    await page.goto(origin+"/#top");
    await page.evaluate(()=>document.fonts.ready);
    const wallet = page.locator("#wallet-trigger");
    const headerBox = await wallet.boundingBox();
    await page.getByRole("link",{name:"Explore live markets"}).click();
    await page.locator(".market-placeholders").waitFor();
    assert.equal(await page.locator("#demo").isVisible(),false);
    assert.deepEqual(await wallet.boundingBox(),headerBox);
    assert.ok((await page.locator("body > footer").boundingBox()).y >= 800);
    demoScript.resolve();
    search.resolve();
    await page.locator(".pa-results article").waitFor();
    const refresh = Promise.withResolvers();
    await page.route("**/api/markets*",async route=>{await refresh.promise; await route.fulfill({json:{markets:[item]}});});
    await page.locator(".pa-search button").click();
    assert.equal(await page.locator(".pa-results article").count(),1);
    assert.ok(await page.locator(".pa-results").evaluate(el=>el.inert));
    refresh.resolve();
    await page.locator(".pa-results:not([aria-busy])").waitFor();
    await page.locator(".pa-results button.yes").click();
    const dialog = page.locator("#order-window[open]");
    const frame = await dialog.boundingBox();
    tradeScript.resolve();
    await page.locator("#fields").waitFor();
    assert.deepEqual(await dialog.boundingBox(),frame);
    await page.getByRole("button",{name:"Close order"}).click();
    await page.getByRole("link",{name:"Simulation",exact:true}).click();
    const quote = page.locator('[data-action="quote"]');
    await quote.scrollIntoViewIfNeeded();
    const before = await page.evaluate(()=>scrollY);
    await quote.click();
    await page.locator('[data-action="connect"]').click();
    await page.locator('[data-action="approve"]').click();
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before) <= 1);
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test("returning to Live retries a failed search and keeps a successful result", {skip:!chrome,timeout:15000}, async()=>{
  const server = await startServer(0);
  const browser = await chromium.launch({executablePath:chrome});
  try {
    const page = await browser.newPage({reducedMotion:"reduce"});
    let requests = 0;
    await page.route("**/api/markets*",route=>{
      requests++;
      return requests === 1 ? route.fulfill({status:503,json:{error:"unavailable"}}) :
        route.fulfill({json:{markets:[{id:"POLY-123",title:"Recovered market",sourceUrl:"https://jup.ag/prediction/POLY-1",yesCents:45,noCents:55}]}});
    });
    const origin = "http://127.0.0.1:" + server.address().port;
    await page.goto(origin+"/demo/#live-markets");
    await page.locator(".pa-live-status").filter({hasText:"unavailable"}).waitFor();
    const simulation = page.getByRole("link",{name:"Simulation",exact:true});
    const live = page.getByRole("link",{name:"Live markets",exact:true});
    await simulation.click();
    await live.click();
    await page.locator(".pa-results article").filter({hasText:"Recovered market"}).waitFor({timeout:2500});
    await simulation.click();
    await live.click();
    await page.locator(".lab-modes a[aria-current=page]").filter({hasText:"Live markets"}).waitFor();
    await page.locator(".pa-results:not([aria-busy])").waitFor();
    assert.equal(requests,2);
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
