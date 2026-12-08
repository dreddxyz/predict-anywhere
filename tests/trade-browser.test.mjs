import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {chromium} from "playwright-core";
import {Keypair,PublicKey,TransactionInstruction,TransactionMessage,VersionedTransaction} from "@solana/web3.js";
import {startServer} from "../scripts/serve.mjs";
import {microAmount,units,mints,validatePreview} from "../public/trade-core.mjs";

test("live deposits use exact stablecoin units and enforce the venue minimum", () => {
  for (const bad of ["4.999999","1e4","-5","5.0000001","Infinity","99999999999999"]) assert.throws(() => microAmount(bad));
  assert.equal(units(microAmount("9007199255.000001")),"9007199255.000001");
});

test("price-only preview rejects signable responses and inconsistent order terms", () => {
  const intent={marketId:"POLY-1",isYes:true,depositAmount:"5000000"};
  const order={...intent,isBuy:true,orderPubkey:null,contractsMicro:"6000000",payoutUsd:"6000000",
    estimatedTotalFeeUsd:"40000",orderCostUsd:"4900000",maxBuyPriceUsd:"800000"};
  const build={order,transaction:null,txMeta:null};
  assert.equal(validatePreview(build,intent),order);
  assert.throws(()=>validatePreview({...build,transaction:"unexpected"},intent));
  for (const patch of [{isYes:false},{marketId:"POLY-2"},{orderCostUsd:"5000001"},{maxBuyPriceUsd:"0"},{payoutUsd:null},{payoutUsd:"6000001"},{estimatedTotalFeeUsd:"4900001"}])
    assert.throws(()=>validatePreview({...build,order:{...order,...patch}},intent));
});

const chrome = [process.env.CHROME_BIN,"C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(p=>p && existsSync(p));
test("wallet ticket verifies review, rejection, submission, reload and partial fill against local fixtures", {skip:!chrome,timeout:45000}, async () => {
  const server = await startServer(0);
  const browser = await chromium.launch({executablePath:chrome,headless:true});
  try {
    const page = await browser.newPage({viewport:{width:320,height:800}});
    const actor = Keypair.generate(), owner = actor.publicKey.toBase58();
    const blockhash = Keypair.generate().publicKey.toBase58(), order = Keypair.generate().publicKey.toBase58();
    const tx = new VersionedTransaction(new TransactionMessage({payerKey:actor.publicKey,recentBlockhash:blockhash,
      instructions:[new TransactionInstruction({programId:new PublicKey("3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp"),keys:[{pubkey:new PublicKey(order),isWritable:true,isSigner:false}],data:Buffer.alloc(0)})]}).compileToV0Message());
    const unsigned = Buffer.from(tx.serialize()).toString("base64");
    tx.sign([actor]);
    const altered = new VersionedTransaction(tx.message);
    altered.message.recentBlockhash = Keypair.generate().publicKey.toBase58();
    altered.sign([actor]);
    const changed = Buffer.from(altered.serialize()).toString("base64");
    tx.message.recentBlockhash = blockhash;
    await page.addInitScript(({owner,signed,changed}) => {
      const account={address:owner,chains:["solana:mainnet"],features:["solana:signTransaction"]};
      const wallet={name:"Fixture wallet",version:"1.0.0",chains:account.chains,accounts:[account],features:{
        "standard:connect":{connect:async()=>({accounts:[account]})},"standard:events":{on:()=>()=>{}},
        "solana:signTransaction":{signTransaction:async()=>{
          if (!globalThis.testApprove) throw Error("User rejected the signature");
          return [{signedTransaction:Uint8Array.from(atob(globalThis.testApprove === "alter" ? changed : signed),c=>c.charCodeAt(0))}];
        }}}};
      window.addEventListener("wallet-standard:app-ready",e=>e.detail.register(wallet));
    },{owner,changed,signed:Buffer.from(tx.serialize()).toString("base64")});
    const id="POLY-123", eventId="POLY-456";
    let executions=0, builds=0, wrongSide=true, wrongAccount=false, closed=false;
    await page.route("https://api.mainnet-beta.solana.com/**",route=>route.fulfill({json:{result:{value:[{account:{data:{parsed:{info:{tokenAmount:{amount:"9000000"}}}}}}]}}}));
    await page.route("https://api.jup.ag/**", async route=>{
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/ultra/v1/holdings/"+owner) return route.fulfill({json:{amount:"1000000",tokens:{[mints.USDC]:[
        {amount:"9000000",decimals:6,isFrozen:false},{amount:"5000000",decimals:6,isFrozen:true}
      ]}}});
      const path=pathname.split("/v1/")[1];
      let json;
      if (path==="markets/"+id) json={marketId:id,eventId,provider:"polymarket",status:"open",title:"Above $200",clobTokenIds:["123","456"],pricing:{buyYesPriceUsd:640000,buyNoPriceUsd:360000},outcomes:["Yes","No"],rulesPrimary:"Fixture rules",closeTime:Math.ceil(Date.now()/1000)+3600};
      else if(path==="events/"+eventId) json={eventId,isActive:true,metadata:{title:"SOL close"}};
      else if(path==="trading-status") json={trading_active:true};
      else if(path==="orders") {
        builds++;
        assert.deepEqual(route.request().postDataJSON(), {marketId:id,isYes:false,isBuy:true,ownerPubkey:owner,depositMint:mints.USDC,depositAmount:"7125000"});
        json={transaction:unsigned,requiredSigners:[owner],txMeta:{blockhash},execution:{context:{type:"create_order",test:"only"}},order:{
          userPubkey:owner,marketId:id,isYes:wrongSide,isBuy:true,orderPubkey:wrongAccount ? blockhash : order,contractsMicro:"12000000",orderCostUsd:"7000000",maxBuyPriceUsd:"600000",estimatedTotalFeeUsd:"100000"}};
      } else if(path==="execute") {
        executions++;
        assert.equal(route.request().postDataJSON().signedTransaction,Buffer.from(tx.serialize()).toString("base64"));
        assert.deepEqual(route.request().postDataJSON().context,{type:"create_order",test:"only"});
        json={status:"Success",signature:"3".repeat(87)};
      } else if(path==="orders/status/"+order) json={orderPubkey:order,status:"partially_filled",latestEventType:closed ? "order_closed" : "order_filled"};
      else throw Error(path);
      await route.fulfill({json});
    });
    const origin="http://127.0.0.1:"+server.address().port;
    await page.route("**/api/markets*",route=>route.fulfill({json:{provider:"Jupiter",markets:[
      {id,title:"SOL close · Above $200",sourceUrl:"https://jup.ag/prediction/"+eventId,yesCents:64,noCents:36}
    ]}}));
    await page.route("https://clob.polymarket.com/**",route=>route.fulfill({json:{history:[{t:1,p:.6},{t:2,p:.64}]}}));
    await page.goto(origin+"/#live-markets");
    await page.waitForURL("**/demo/#live-markets");
    const headerWallet = page.locator("#wallet-trigger");
    await headerWallet.click();
    await page.getByRole("button",{name:"Fixture wallet",exact:true}).click();
    await page.getByRole("heading",{name:"Your wallet"}).waitFor();
    assert.equal(await headerWallet.getAttribute("title"), owner);
    assert.equal(builds,0);
    await page.keyboard.press("Escape");
    const card = page.locator(".pa-results article").first();
    await card.locator("button.no").click();
    const modal = page.getByRole("dialog");
    await modal.locator("#timing").filter({hasText:"Closes"}).waitFor();
    assert.equal(await modal.locator("#prepare").innerText(),"Review order");
    assert.ok(await modal.getByRole("radio",{name:/^NO/}).isChecked());
    await modal.locator("#history:not([hidden])").waitFor();
    await modal.getByRole("radio",{name:/^YES/}).check();
    await modal.locator("#amount").fill("10");
    assert.equal(await modal.locator("#payout").textContent(),"$15.63");
    await page.keyboard.press("Escape");
    assert.equal(await modal.count(),0);
    assert.ok(await card.locator("button.no").evaluate(b=>document.activeElement===b));
    await card.locator(".market-title").click();
    await page.locator("#timing").filter({hasText:"Closes"}).waitFor();
    assert.equal(await page.locator('input[name="side"]:checked').count(),0);
    await page.getByRole("button",{name:"Close order",exact:true}).click();
    assert.equal(new URL(page.url()).hash,"#live-markets");
    await page.goto(origin+"/trade.html#market="+id+"&side=NO&amount=7.125");
    await page.getByText("SOL close · Above $200").waitFor();
    assert.ok(await page.getByRole("radio",{name:/^NO/}).isChecked());
    await page.getByRole("radio",{name:/^YES/}).check();
    await page.getByRole("radio",{name:/^NO/}).check();
    assert.equal(await page.locator("#amount").inputValue(),"7.125");
    assert.equal(await page.locator("#prepare").innerText(),"Review order");
    await page.getByText("Wallet balance · 9 USDC").waitFor();
    assert.equal(builds,0);
    await page.locator("#prepare").click();
    await page.getByText("Jupiter did not return a signable quote matching this order.").waitFor();
    wrongSide=false;
    wrongAccount=true;
    await page.locator("#prepare").click();
    await page.getByText("Unexpected Solana transaction. Request a fresh quote.").waitFor();
    assert.equal(executions,0);
    wrongAccount=false;
    await page.locator("#prepare").click();
    await page.getByText("Estimated contracts · 12",{exact:false}).waitFor();
    await page.locator("#approve").click();
    await page.getByText("User rejected the signature").waitFor();
    assert.equal(executions,0);
    await page.evaluate(()=>{globalThis.testApprove="alter";});
    await page.locator("#prepare").click();
    await page.locator("#approve").click();
    await page.getByText("The returned transaction differs from the reviewed order.").waitFor();
    assert.equal(executions,0);
    await page.evaluate(()=>{globalThis.testApprove=true;});
    await page.locator("#prepare").click();
    await page.locator("#approve").click();
    await page.getByText("Transaction submitted.",{exact:false}).waitFor();
    await page.evaluate(()=>sessionStorage.clear());
    await page.reload();
    await page.getByText("A previous submission",{exact:false}).waitFor();
    assert.equal(await page.locator("#prepare").isDisabled(),true);
    await page.locator("#refresh").click();
    await page.getByText("Jupiter order status · partially filled").waitFor();
    assert.ok(await page.locator("#another").isHidden());
    closed=true;
    await page.locator("#refresh").click();
    await page.getByText("Jupiter order status · partially filled · order closed").waitFor();
    await page.locator("#another").click();
    assert.ok(await page.locator("#prepare").isEnabled());
    assert.equal(executions,1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  } finally {await browser.close(); await new Promise(resolve=>server.close(resolve));}
});
