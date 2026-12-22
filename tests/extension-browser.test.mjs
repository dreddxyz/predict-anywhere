import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {startServer} from "../scripts/serve.mjs";

const chromePath = process.env.PREDICT_CHROME_FOR_TESTING;
const extensionDir = fileURLToPath(new URL("../extension", import.meta.url));
test("unpacked extension loads, matches a public X fixture once, rejects DMs and searches its real panel", {skip: !chromePath && "Set PREDICT_CHROME_FOR_TESTING to a Chrome for Testing executable", timeout: 60000}, async () => {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launchPersistentContext("", {
    executablePath: path.resolve(chromePath), channel: "chromium", headless: true, viewport:null,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--load-extension=" + extensionDir, "--disable-extensions-except=" + extensionDir]
  });
  const server = await startServer(0);
  const localBuild = "http://127.0.0.1:" + server.address().port;
  const publicOrigin = "https://predict-anywhere.don-rail-a217ad.workers.dev";
  try {
    async function serveBuild(route) {
      const url = new URL(route.request().url());
      await route.fulfill({response:await route.fetch({url:localBuild+url.pathname})});
    }
    await browser.route(publicOrigin+"/**",serveBuild);
    await browser.route("http://127.0.0.1:4173/**",serveBuild);
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent("serviceworker", {timeout: 10000});
    const extensionId = new URL(worker.url()).hostname;
    assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().name), "Predict Anywhere");
    const expiry = new Date(Date.now() + 180 * 86400_000).toISOString();
    await worker.evaluate(value => {
      const fixture = {id: "POLY-12345", title: "Will Solana achieve ETF approval?", sourceUrl: "https://jup.ag/prediction/FIXTURE-101",
        closeTime: value, yesCents: 63.4, noCents: 37, rules: "Controlled test fixture.", updatedAt: new Date().toISOString()};
      globalThis.probeRequests = [];
      globalThis.openedPanel = false;
      chrome.sidePanel.onOpened?.addListener(() => { globalThis.openedPanel = true; });
      globalThis.fetch = async input => {
        const url = new URL(input);
        globalThis.probeRequests.push(url.href);
        if (["unlisted","backpay","airdrop"].includes(url.searchParams.get("q"))) return Response.json({provider:"Jupiter Predict", markets:[]});
        if (url.searchParams.get("q") === "claude") return Response.json({provider:"Jupiter Predict", markets:[{...fixture,title:"Next Claude Opus release"}]});
        if (url.searchParams.get("q") === "offline") return new Response(null, {status: 503});
        if (url.searchParams.get("q") === "bitcoin") return Response.json({provider:"Jupiter Predict", markets:[
          {...fixture, id:"POLY-901", title:"Will Bitcoin hit $100k by June 30?"},
          {...fixture, id:"POLY-902", title:"Will Bitcoin close at $100k on June 30?"}
        ]});
        if (url.searchParams.get("q") === "solana") return Response.json({provider:"Jupiter Predict", markets:[{...fixture,id:"POLY-777",title:"Will Ethereum achieve ETF approval?"},{...fixture,id:"POLY-888",title:"Solana all time high?"},fixture]});
        const markets = url.searchParams.has("q")
          ? Array.from({length:10},(_,i)=>({...fixture,id:"POLY-"+(12340+i),title:(url.searchParams.get("q")==="local transport" ? "Local transport funding?" : fixture.title)+" · "+i}))
          : [fixture];
        return Response.json({provider: "Jupiter Predict", markets});
      };
    }, expiry);
    const page = await browser.newPage();
    await page.route("https://x.com/**", route => route.fulfill({contentType: "text/html", body:
      '<!doctype html><style>body{padding-block:1800px}</style><article data-testid="tweet"><a href="/news/status/123"><time>now</time></a><p data-testid="tweetText">Solana ETF approval is under review</p></article>'}));
    await page.goto("https://x.com/home");
    const hosts = page.locator("[data-predict-anywhere]");
    await hosts.first().waitFor({state: "attached"});
    const d = await browser.newCDPSession(page);
    const dom = async () => JSON.stringify(await d.send("DOM.getDocument", {depth: -1, pierce: true}));
    async function clickClosedButton(label) {
      const session = await d.send("DOM.getDocument", {depth:-1,pierce:true});
      function find(node) {
        if (node.nodeName === "BUTTON" && node.children?.some(child => child.nodeValue === label)) return node;
        for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) {
          const button = find(child);
          if (button) return button;
        }
      }
      const node = find(session.root);
      assert.ok(node, label);
      await d.send("DOM.scrollIntoViewIfNeeded", {nodeId:node.nodeId});
      const {model} = await d.send("DOM.getBoxModel", {nodeId:node.nodeId});
      await page.mouse.click((model.content[0]+model.content[4])/2,(model.content[1]+model.content[5])/2);
    }
    async function waitForText(text) {
      for (let i=0; i<80; i++) {
        if ((await dom()).includes(text)) return;
        await page.waitForTimeout(50);
      }
      assert.fail("Missing inline text: "+text);
    }
    assert.deepEqual(await worker.evaluate(() => globalThis.probeRequests), []);
    const pagesBefore = browser.pages().length;
    await clickClosedButton("Find prediction markets");
    await waitForText("Will Solana achieve ETF approval?");
    assert.doesNotMatch(await dom(), /Will Ethereum achieve ETF approval/);
    await clickClosedButton("More markets");
    await waitForText("Solana all time high?");
    await waitForText("2 of 2");
    await clickClosedButton("More markets");
    await waitForText("Will Solana achieve ETF approval?");
    assert.equal(browser.pages().length, pagesBefore);
    assert.equal(await worker.evaluate(() => globalThis.openedPanel), false);
    function findSide(node,side) {
      if (node.nodeName === "BUTTON" && node.attributes?.includes(side.toLowerCase())) return node;
      for (const child of [...(node.children || []),...(node.shadowRoots || [])]) {
        const found = findSide(child,side);
        if (found) return found;
      }
    }

    const activeTab = () => worker.evaluate(async()=>{
      const w = await chrome.windows.getLastFocused({populate:true});
      return {id:w.id,tab:w.tabs.find(t=>t.active).id};
    });

    async function checkOrder(source,side,historyAvailable,cardIndex=0,closeDuringLoad=false) {
      await source.bringToFront();
      const sourceUrl = source.url();
      const card = source.locator("[data-predict-anywhere]").nth(cardIndex);
      await card.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      const session = await browser.newCDPSession(source);
      const {root} = await session.send("DOM.getDocument",{depth:-1,pierce:true});
      const {nodeIds} = await session.send("DOM.querySelectorAll",{nodeId:root.nodeId,selector:"[data-predict-anywhere]"});
      const {node} = await session.send("DOM.describeNode",{nodeId:nodeIds[cardIndex],depth:-1,pierce:true});
      const button = findSide(node,side);
      assert.ok(button,"Extension card exposes "+side);
      await session.send("DOM.scrollIntoViewIfNeeded",{nodeId:button.nodeId});
      const {model} = await session.send("DOM.getBoxModel",{nodeId:button.nodeId});
      await session.detach();

      const market = Promise.withResolvers(), history = Promise.withResolvers();
      const quoteRoute = "https://api.jup.ag/prediction/v1/**";
      const graphRoute = "https://clob.polymarket.com/prices-history*";
      const quote = async route=>{
        const url = new URL(route.request().url());
        if (url.pathname.endsWith("/events/POLY-777")) return route.fulfill({json:{eventId:"POLY-777",isActive:true,metadata:{title:"Solana ETF"}}});
        assert.ok(url.pathname.endsWith("/markets/POLY-12345"));
        await market.promise;
        await route.fulfill({json:{marketId:"POLY-12345",eventId:"POLY-777",title:"Approval",status:"open",provider:"polymarket",
          closeTime:Date.now()/1000+86400,outcomes:["Yes","No"],rulesPrimary:"Fixture rules",clobTokenIds:["123","456"],
          pricing:{buyYesPriceUsd:634000,buyNoPriceUsd:370000}}});
      };
      const graph = async route=>{
        await history.promise;
        if (closeDuringLoad) return;
        await route.fulfill(historyAvailable ? {json:{history:[{t:1,p:.60},{t:2,p:.634}]}} : {status:503,body:"Unavailable"});
      };
      await browser.route(quoteRoute,quote);
      await browser.route(graphRoute,graph);
      const originWindow = await activeTab();
      const startingPoint = await card.evaluate(el=>{
        const position = () => {
          const r = el.getBoundingClientRect();
          return JSON.stringify([scrollX,scrollY,r.x,r.y,r.width,r.height]);
        };
        const before = position();
        if (scrollY <= 0) throw Error("Source must already be scrolled");
        const positions = new Set([before]);
        const sample = () => positions.add(position());
        let frame;
        function tick() {sample();frame=requestAnimationFrame(tick);}
        tick();
        window.addEventListener("scroll",sample);
        window.finishReturnProbe = () => {
          cancelAnimationFrame(frame);
          window.removeEventListener("scroll",sample);
          sample();
          return [...positions];
        };
        return before;
      });
      const [popup] = await Promise.all([browser.waitForEvent("page"),
        source.mouse.click((model.content[0]+model.content[4])/2,(model.content[1]+model.content[5])/2)]);
      try {
        await popup.waitForURL(new RegExp("market=POLY-12345&side="+side+"&display=popup"));
        assert.ok(await worker.evaluate(async url=>(await chrome.windows.getAll({populate:true})).some(w=>w.type==="popup" && w.tabs.some(t=>t.url===url)),popup.url()));
        await popup.locator(".ticket-loading").waitFor();
        const shell = popup.locator("#trade-page");
        const frame = await shell.boundingBox();
        if (!historyAvailable) await popup.emulateMedia({reducedMotion:"reduce"});
        market.resolve();
        const selected = popup.locator('input[name="side"]:checked');
        await popup.locator(".choice.yes").waitFor();
        assert.equal(await selected.inputValue(),side);
        assert.equal(await popup.locator("#history").isVisible(),false);
        assert.deepEqual(await shell.boundingBox(),frame,"Order surface stays in place after loading");
        if (!closeDuringLoad) {
          // Record each rendered frame, including the graph reveal.
          await popup.evaluate(()=>{
            window.geometryChanges = new Set();
            window.captureButtons = () => {
              const boxes = [...document.querySelectorAll(".side-group .choice, #amount, #prepare")].map(el=>{
                const {x,y,width,height} = el.getBoundingClientRect();
                return [x,y,width,height];
              });
              window.geometryChanges.add(JSON.stringify([scrollY,document.getElementById("trade-page").scrollTop,...boxes]));
              window.buttonFrame = requestAnimationFrame(window.captureButtons);
            };
            window.captureButtons();
          });
          history.resolve();
          await popup.locator("#history-note").filter({hasText:historyAvailable ? "Polymarket" : "unavailable"}).waitFor();
          await popup.evaluate(async()=>{
            await Promise.all(document.querySelector("#history").getAnimations().map(anim=>anim.finished));
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            cancelAnimationFrame(window.buttonFrame);
          });
          assert.equal(await popup.locator("#history").isVisible(),historyAvailable);
          assert.equal(await popup.evaluate(()=>window.geometryChanges.size),1,"Controls stay still throughout history loading");
        }
        const closed = popup.waitForEvent("close");
        if (side === "YES") await popup.getByRole("link",{name:"Close order window"}).click();
        else await worker.evaluate(async url=>{
          const w=(await chrome.windows.getAll({populate:true})).find(w=>w.type==="popup" && w.tabs.some(t=>t.url===url));
          await chrome.windows.remove(w.id);
        },popup.url());
        await closed;
        assert.deepEqual(await activeTab(),originWindow,"Chrome returns to the original window and tab");
        await source.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(source.url(),sourceUrl);
        assert.deepEqual(await source.evaluate(()=>window.finishReturnProbe()),[startingPoint],
          "Closing the order preserves the scroll offset and card position in every sampled frame");
      } finally {
        market.resolve(); history.resolve();
        if (!popup.isClosed()) await popup.close();
        await browser.unroute(quoteRoute,quote);
        await browser.unroute(graphRoute,graph);
      }
    }
    await checkOrder(page,"YES",true);
    await checkOrder(page,"NO",false);
    await checkOrder(page,"YES",true,0,true);
    assert.equal(page.url(),"https://x.com/home");
    await page.locator("article").evaluate(el => {el.append(document.createElement("span")); el.append(document.createElement("span"));});
    await page.waitForTimeout(300);
    assert.equal(await hosts.count(), 1);
    assert.deepEqual(await worker.evaluate(() => globalThis.probeRequests), [publicOrigin+"/api/markets?q=solana"]);
    await clickClosedButton("More markets");
    await waitForText("2 of 2");
    await waitForText("Solana all time high?");
    assert.equal(await worker.evaluate(() => globalThis.openedPanel), false);
    await clickClosedButton("Open sidebar");
    await worker.evaluate(async () => {
      for (let i=0; i<80; i++) {
        const entries = Object.values(await chrome.storage.session.get(null));
        if (entries.some(item => item.autoSearch && item.terms === "solana")) return;
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      throw Error("No related-market query from the matched card");
    });
    async function setPost(text) {
      const previous = await hosts.first().elementHandle();
      await page.locator("[data-testid=tweetText]").evaluate((el,value) => { el.textContent = value; }, text);
      await page.waitForFunction(host => !host.isConnected, previous);
      await previous.dispose();
      await hosts.first().waitFor({state:"attached"});
    }
    await setPost("BTC could close at $100k on June 30");
    await clickClosedButton("Find prediction markets");
    await waitForText("Will Bitcoin close at $100k on June 30?");
    await waitForText("Post terms overlap");
    await clickClosedButton("More markets");
    await waitForText("Will Bitcoin hit $100k by June 30?");
    await waitForText("Related topic only");
    await setPost("offline");
    await waitForText("Find prediction markets");
    await clickClosedButton("Find prediction markets");
    await waitForText("Try again");
    await clickClosedButton("Try again");
    await waitForText("Try again");
    await setPost("launch $backpay today 17:00 utc get in the queue to claim $ backpay.cash/claim");
    await waitForText("Find prediction markets");
    await clickClosedButton("Find prediction markets");
    await waitForText("No related open markets");
    assert.doesNotMatch(await dom(), /Trending on Jupiter|Will Solana achieve ETF approval/);
    for (const story of ["claude’s getting a little too comfortable", "airdrop Claude AI"]) {
      await setPost(story);
      await clickClosedButton("Find prediction markets");
      await waitForText("Next Claude Opus release");
      await waitForText("Results for “claude”");
      await waitForText("Related topic only");
    }
    assert.ok(await worker.evaluate(() => globalThis.probeRequests.every(u => new URL(u).searchParams.has("q"))));
    await setPost("Local transport update");
    await page.waitForFunction(() => !!document.querySelector("[data-predict-anywhere]"));
    await page.waitForTimeout(300);
    assert.match(await dom(), /Find prediction markets/);
    await clickClosedButton("Find prediction markets");
    await waitForText("1 of 10");
    await waitForText("Local transport funding? · 0");
    await clickClosedButton("More markets");
    await waitForText("Local transport funding? · 1");
    await clickClosedButton("Open sidebar");
    const prepared = await worker.evaluate(async () => Object.values(await chrome.storage.session.get(null)).map(entry => entry.terms));
    assert.ok(prepared.includes("local transport"));
    if (await worker.evaluate(() => !!chrome.sidePanel.onOpened)) {
      await worker.evaluate(async () => {
        for (let attempts = 0; attempts < 50 && !globalThis.openedPanel; attempts++) await new Promise(resolve => setTimeout(resolve, 20));
      });
      assert.equal(await worker.evaluate(() => globalThis.openedPanel), true);
    }
    const beforePrivate = await worker.evaluate(() => globalThis.probeRequests.length);
    await page.evaluate(() => {
      history.pushState({}, "", "/messages/123");
      document.body.insertAdjacentHTML("beforeend", '<article data-testid="tweet"><a href="/news/status/999"><time>now</time></a><p data-testid="tweetText">Solana ETF approval</p></article>');
    });
    await page.waitForFunction(() => !document.querySelector("[data-predict-anywhere]"));
    assert.equal(await worker.evaluate(() => globalThis.probeRequests.length), beforePrivate);
    const panel = await browser.newPage();
    await panel.goto("chrome-extension://" + extensionId + "/panel.html");
    await panel.locator("#results [data-predict-anywhere]").first().waitFor({state:"attached"});
    assert.equal(await panel.locator("#topic").inputValue(), "local transport");
    const guide = panel.locator("#fill-guide");
    const guideImage = guide.locator("img");
    assert.equal(await guideImage.getAttribute("src"), null);
    await guide.getByText("How fill verification works").click();
    const step = guide.getByLabel("Illustrated guide");
    const options = step.locator("option");
    assert.equal(await options.count(), 6);
    for (let index = 0; index < 6; index++) {
      await step.selectOption({index});
      assert.equal(await guideImage.evaluate(async img => {
        await img.decode();
        return new URL(img.currentSrc).protocol === "chrome-extension:" && img.naturalWidth === 1200 && img.alt.length > 10;
      }), true);
    }
    await guide.getByText("How fill verification works").click();
    await panel.getByText("Companion settings", {exact: true}).click();
    await panel.locator("#origin").selectOption("http://127.0.0.1:4173");
    await panel.getByRole("button", {name: "Save address"}).click();
    await panel.getByText("Companion address saved.", {exact: true}).waitFor();
    await panel.waitForFunction(() => document.getElementById("guide-example").href === "http://127.0.0.1:4173/demo/?verify=fill#live-markets");
    await browser.addInitScript(()=>{
      const account={address:"11111111111111111111111111111111",chains:["solana:mainnet"],features:["solana:signTransaction"]};
      const wallet={name:"Panel fixture",version:"1.0.0",chains:account.chains,accounts:[account],features:{
        "standard:connect":{connect:async()=>({accounts:[account]})},"standard:events":{on:()=>()=>{}},
        "solana:signTransaction":{signTransaction:()=>{throw Error("Unexpected signing request");}}
      }};
      window.addEventListener("wallet-standard:app-ready",event=>event.detail.register(wallet));
    });
    const [walletWindow]=await Promise.all([browser.waitForEvent("page"),panel.getByRole("button",{name:"Connect wallet",exact:true}).click()]);
    await walletWindow.getByRole("button",{name:"Panel fixture"}).click();
    await panel.getByRole("button",{name:"1111…1111"}).waitFor();
    await walletWindow.getByRole("button",{name:"Disconnect from Predict Anywhere"}).click();
    await panel.getByRole("button",{name:"Connect wallet",exact:true}).waitFor();
    await walletWindow.close();
    await panel.getByLabel("Search topic").fill("Solana");
    await panel.getByRole("button", {name: "Find markets", exact: true}).click();
    await panel.locator("#results [data-predict-anywhere]").first().waitFor({state: "attached"});
    assert.match(await panel.locator("#status").innerText(), /10 open markets from Jupiter Predict/);
    assert.ok((await worker.evaluate(() => globalThis.probeRequests)).includes("http://127.0.0.1:4173/api/markets?q=Solana"));
    await checkOrder(panel,"NO",true,5);
    await checkOrder(panel,"YES",false,5);
    await checkOrder(panel,"NO",true,5,true);
    await panel.getByLabel("Search topic").fill("offline");
    await panel.getByRole("button", {name: "Find markets", exact: true}).click();
    await panel.getByText("The market provider is unavailable.", {exact: false}).waitFor();
    assert.equal(await panel.locator("#results [data-predict-anywhere]").count(), 0);
  } finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
});

