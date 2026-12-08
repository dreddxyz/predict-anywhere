import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {chromium} from "playwright-core";
import {PublicKey} from "@solana/web3.js";
import {startServer} from "../scripts/serve.mjs";

const chrome=[process.env.CHROME_BIN,"C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(p=>p && existsSync(p));
const recording=JSON.parse(readFileSync(new URL("../public/evidence/jupiter-fill.json",import.meta.url)));
test("production WASM verifies public history and restored receipts, with explicit recovery", {skip:!chrome}, async()=>{
  const server=await startServer(0);
  const browser=await chromium.launch({executablePath:chrome});
  try {
    const page=await browser.newPage();
    const origin="http://127.0.0.1:"+server.address().port;
    let mode="error", wasm=0, lookups=0, recordings=0;
    let fixture=structuredClone(recording);
    page.on("request",r=>{
      if(r.url().endsWith(".wasm")) {wasm++;assert.equal(new URL(r.url()).origin,origin);}
      if(r.url().endsWith("/evidence/jupiter-fill.json")) recordings++;
    });
    await page.route("**/api/markets*",r=>r.fulfill({json:{markets:[]}}));
    await page.route("https://api.jup.ag/**",r=>{
      if (!r.request().url().includes("/orders/status/")) return r.fulfill({status:404,json:{}});
      lookups++;
      assert.equal(r.request().url().split("/").pop(),fixture.order);
      return mode==="error" ? r.fulfill({status:503,json:{}}) : r.fulfill({json:fixture.history});
    });
    await page.route("**/api/fill-transaction/*",r=>{
      assert.equal(r.request().url().split("/").pop(),fixture.history.history[1].signature);
      return r.fulfill({json:fixture.rpc});
    });
    await page.addInitScript(()=>{
      const networkFetch=window.fetch;
      window.fetch=(url,options)=>{
        if(String(url).includes("/orders/status/")) window.fillSignal=options.signal;
        return networkFetch(url,options);
      };
    });
    const main=await page.goto(origin+"/demo/#live-markets");
    const csp=main.headers()["content-security-policy"];
    assert.ok(csp.includes("'wasm-unsafe-eval'") && !csp.includes("'unsafe-eval'"));
    await page.getByText("Public Jupiter example · Verify Solana settlement",{exact:true}).click();
    const panel=page.locator("#public-fill");
    await panel.getByRole("button",{name:"Verify fill on Solana"}).waitFor();
    assert.equal(wasm,0);
    await panel.getByRole("button",{name:"Verify fill on Solana"}).click();
    await panel.getByRole("button",{name:"Retry"}).waitFor();
    assert.equal(lookups,1); assert.equal(recordings,0);
    assert.match(await panel.innerText(),/Jupiter returned HTTP 503/);
    await panel.getByRole("button",{name:"Replay recorded example"}).click();
    await panel.getByText("Partial fill verified").waitFor();
    assert.match(await panel.innerText(),/Public Jupiter example · Recorded replay · captured/);
    assert.equal(recordings,1);
    await panel.getByRole("button",{name:"Verify fill on Solana"}).click();
    await panel.getByRole("button",{name:"Retry"}).waitFor();
    mode="live";
    await panel.getByRole("button",{name:"Retry"}).click();
    await panel.getByText("Partial fill verified").waitFor();
    assert.match(await panel.innerText(),/Live verification/);
    assert.match(await panel.innerText(),/477505083/);
    assert.match(await panel.innerText(),/11869 lamports/);
    assert.equal(await panel.locator("a").getAttribute("href"),"https://explorer.solana.com/tx/"+fixture.history.history[1].signature);

    await page.route("**/*.wasm",r=>r.fulfill({status:503,body:""}));
    await panel.getByRole("button",{name:"Verify fill on Solana"}).click();
    await panel.getByRole("button",{name:"Retry"}).waitFor();
    assert.match(await panel.innerText(),/Verifier download failed/);
    await page.getByRole("link",{name:"Simulation",exact:true}).click();
    assert.ok(await page.locator("#pa-post-picker").isVisible());
    await page.getByRole("link",{name:"Live markets",exact:true}).click();
    await page.unroute("**/*.wasm");
    await panel.getByRole("button",{name:"Retry"}).click();
    await panel.getByText("Partial fill verified").waitFor();

    // Closing the disclosure cancels its fetch. A disabled second click cannot issue another.
    let heldCalls=0, pending;
    const heldURL="**/orders/status/*";
    const requested=page.waitForRequest(heldURL,{timeout:5000});
    await page.route(heldURL,r=>{heldCalls++;pending=r;});
    await panel.getByRole("button",{name:"Verify fill on Solana"}).click();
    await page.waitForFunction(()=>window.fillSignal && !window.fillSignal.aborted && document.querySelector("#public-fill button").disabled);
    await requested;
    await panel.locator("button").first().evaluate(button=>button.click());
    await page.getByText("Public Jupiter example · Verify Solana settlement",{exact:true}).click();
    await page.waitForFunction(()=>window.fillSignal.aborted);
    await pending.abort().catch(()=>{});
    await page.unroute(heldURL);
    assert.equal(heldCalls,1);

    // Independent synthetic receipt with a different address in both pieces of on-chain evidence.
    fixture=structuredClone(recording);
    const key=new PublicKey(new Uint8Array(32).fill(17));
    fixture.order=fixture.history.orderPubkey=key.toBase58();
    const tx=fixture.rpc.result;
    tx.transaction.message.accountKeys[4]=fixture.order;
    tx.meta.logMessages=tx.meta.logMessages.map(line=>{
      if(!line.startsWith("Program data: eHxt")) return line;
      const bytes=Buffer.from(line.slice(14),"base64");
      key.toBuffer().copy(bytes,8);
      return "Program data: "+bytes.toString("base64");
    });
    await page.addInitScript(order=>sessionStorage.setItem("predict-order:POLY-123",JSON.stringify({order,signature:null})),fixture.order);
    await page.goto(origin+"/trade.html#market=POLY-123&side=YES");
    const receipt=page.locator("#receipt-fill");
    await receipt.getByRole("button",{name:"Verify fill on Solana"}).click();
    await receipt.getByText("Partial fill verified").waitFor();
    assert.ok((await receipt.innerText()).includes(fixture.order));
    assert.doesNotMatch(await receipt.innerText(),/Public Jupiter example/);
    tx.transaction.message.instructions[2].accounts[4]=3;
    await receipt.getByRole("button",{name:"Verify fill on Solana"}).click();
    await receipt.getByText(/Evidence mismatch/).waitFor();
    fixture.history.history=[];
    await receipt.getByRole("button",{name:"Verify fill on Solana"}).click();
    await receipt.getByText(/has not reported a fill/).waitFor();
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
});
