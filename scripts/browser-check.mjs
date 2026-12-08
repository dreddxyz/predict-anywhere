import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { startServer } from "./serve.mjs";

const executablePath = [process.env.CHROME_BIN, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(path => path && existsSync(path));
if (!executablePath) throw new Error("Set CHROME_BIN to an installed Chrome executable.");
const server = process.env.CHECK_ORIGIN ? null : await startServer(0);
const url = process.env.CHECK_ORIGIN ?? ("http://127.0.0.1:" + server.address().port);
const browser = await chromium.launch({executablePath, headless:true, ignoreDefaultArgs:["--hide-scrollbars"]});
try {
  await mkdir("artifacts", {recursive:true});
  for (const width of [1440, 390, 320, 768]) {
    const height = width >= 1000 ? 900 : 844;
    const page = await browser.newPage({viewport:{width, height}, deviceScaleFactor:width === 390 ? 2 : 1, reducedMotion:width === 1440 ? "no-preference" : "reduce"});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const response = await page.goto(url, {waitUntil:"networkidle"});
    assert.equal(response.status(), 200);
    await page.evaluate(() => document.fonts.ready);
    const intro = page.locator(".brand-intro");
    if (width === 1440) {
      await page.keyboard.press("Escape");
      await intro.locator(".south-west .intro-market").waitFor();
      const first = await intro.locator(".north-west strong").innerText();
      await page.waitForFunction(title => document.querySelector(".north-west .intro-market:last-child strong")?.textContent !== title,first);
      assert.ok(await intro.isVisible(),"Intro waits for Get started while examples continue");
    }
    if (width === 1440 || width === 390) await intro.screenshot({path:"artifacts/intro-"+width+".png"});
    const radar = page.locator(".lens-art");
    const initialRadar = await radar.boundingBox();
    if (width === 768) await page.keyboard.press("Enter");
    else await page.getByRole("button",{name:"Get started"}).click();
    await intro.waitFor({state:"hidden"});
    if (width === 1440) {
      const opacity = await page.locator(".signal-first").evaluate(el=>Number(getComputedStyle(el).opacity));
      assert.ok(opacity > .9,"First radar card stays visible through the end of the fade");
    }
    assert.deepEqual(await radar.boundingBox(),initialRadar,"Radar stays in place when the intro closes");
    const brandFocus = await page.locator(".mast .wordmark").evaluate(link=>link.matches(":focus-visible"));
    assert.equal(brandFocus,width === 768,"Only keyboard activation moves visible focus to the brand");
    assert.ok(await page.locator(".lens-art").evaluate(img => img.complete && img.naturalWidth === 1536));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at width " + width);
    if (width === 1440 || width === 390) await page.screenshot({path:"artifacts/landing-" + width + ".png"});
    assert.equal(await page.locator("#pa-sample, #pa-live, #order-window").count(),0);
    assert.equal(await page.locator("#extension + .faq").count(),1);
    const feature = page.locator("#how + .extension-feature");
    await feature.evaluate(el=>el.scrollIntoView({behavior:"instant",block:"center"}));
    await feature.getByRole("button",{name:"Get extension"}).click();
    await page.locator("#install[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#install").waitFor({state:"hidden"});
    assert.ok(await feature.getByRole("button").evaluate(el=>el === document.activeElement));
    if (width === 1440 || width === 390) await feature.screenshot({path:"artifacts/extension-feature-"+width+".png"});
    await page.getByRole("link", {name:"Explore live markets"}).click();
    await page.locator("#pa-live").waitFor();
    await page.locator(".pa-results a").first().waitFor({timeout:20000});
    assert.match(await page.locator(".pa-results a").first().getAttribute("href"), /^https:\/\/jup\.ag\/prediction\//);
    if (width === 1440 || width === 390) await page.screenshot({path:"artifacts/live-" + width + ".png"});
    if (width === 1440 || width === 390) {
      const side = width === 1440 ? "yes" : "no";
      const trigger = page.locator(".pa-results button." + side).first();
      await trigger.click();
      await page.locator("#amount").fill("5");
      await page.locator("#preview").click();
      const preview = page.locator("#preview-result");
      await preview.filter({hasText:"payout if correct"}).waitFor({timeout:20000});
      assert.ok((await preview.innerText()).startsWith(side.toUpperCase()));
      console.log("Live wallet-free quote:",await preview.innerText());
      await page.locator("#amount").fill("6");
      assert.ok(await preview.isHidden());
      await page.keyboard.press("Escape");
      assert.ok(await trigger.evaluate(el=>el === document.activeElement));
    }
    assert.equal(new URL(page.url()).pathname,"/demo/");
    await page.getByRole("link",{name:"Simulation",exact:true}).click();
    await page.locator("#pa-post-picker").waitFor();
    assert.equal(new URL(page.url()).pathname, "/demo/");
    assert.equal(await page.locator("#pa-live").isVisible(),false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('[data-action="quote"]').click();
    await page.locator('[data-action="connect"]').click();
    await page.locator('[data-action="approve"]').click();
    assert.match(await page.locator(".pa-receipt").innerText(), /simulat|practice/i);
    if (width === 390) {
      await page.context().setOffline(true);
      await page.locator('[data-action="edit"]').click();
      await page.locator('[data-action="quote"]').click();
      await page.locator('[data-action="reject"]').click();
      assert.match(await page.locator(".pa-receipt").innerText(), /rejected/i);
      await page.context().setOffline(false);
    }
    await page.getByRole("link",{name:"Back to home"}).click();
    await page.locator(".signal-second").click();
    assert.equal(await page.locator("#pa-post-picker option:checked").innerText(),"Monetary policy");
    await page.goto(url+"/#demo");
    await page.waitForURL("**/demo/");
    await page.getByRole("link",{name:"Live markets"}).click();
    await page.locator("#pa-live").waitFor();
    await page.getByRole("link",{name:"Back to home"}).click();
    await page.waitForLoadState("load");
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    await page.locator(".header-install").click();
    await page.locator("#install[open]").waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"),page.getByRole("link", {name:"Download extension"}).click()]);
    assert.equal(download.suggestedFilename(), "predict-anywhere-chrome.zip");
    await page.getByRole("button",{name:"Close installation instructions"}).click();
    await page.getByText("Who controls my wallet?", {exact:true}).click();
    assert.ok(await page.locator("details[open]").count());

    const guide = page.locator("#fill-guide");
    const choices = guide.getByRole("radio");
    const panels = guide.locator("figure");
    assert.equal(await choices.count(),6);
    assert.equal(await panels.count(),6);
    assert.ok(await choices.first().isChecked(),"The cover is selected on arrival");
    const imageSources = new Set();
    for (let i=0;i<6;i++) {
      if (i===1) {
        await choices.first().focus();
        await page.keyboard.press("ArrowRight");
        assert.ok(await choices.nth(i).evaluate(input=>document.activeElement===input),"ArrowRight moves radio focus");
      } else if (i>1) {
        await guide.locator("label[for]").nth(i).click();
      }
      assert.ok(await choices.nth(i).isChecked());
      const panel = panels.nth(i);
      await panel.waitFor({state:"visible"});
      if (i>0) await panels.nth(i-1).waitFor({state:"hidden"});
      assert.equal(await guide.locator("figure:visible").count(),1);
      const image = panel.locator("img");
      await image.scrollIntoViewIfNeeded();
      imageSources.add(await image.evaluate(async img=>{
        await img.decode();
        return img.currentSrc;
      }));
      const bounds = await image.boundingBox();
      assert.ok(bounds && bounds.width>0 && bounds.x>=-1 && bounds.x+bounds.width<=width+1,"Guide illustration fits at "+width+"px");
    }
    assert.equal(imageSources.size,6,"Each step shows a different illustration");
    const verifierPath = "/demo/?verify=fill#live-markets";
    await guide.locator('a[href="'+verifierPath+'"]').click();
    await page.waitForURL(new URL(verifierPath,url).href);
    await page.locator("#public-fill").getByRole("button",{name:"Verify fill on Solana"}).waitFor();
    assert.deepEqual(errors, []);
    console.log("Verified navigation, quote approval, install ZIP, FAQ, illustrated guide and layout at " + width + "px.");
    await page.close();
  }
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}

