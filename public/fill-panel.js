import {loadVerifier} from "./fill-verifier.js";

export const publicOrder = "DPNEds3S9juVWpSSvZ31ykqksJebQ7ZxhYRdG9EHiKtw";
const historyBase = "https://api.jup.ag/prediction/v1/orders/status/";
const rpcBase = "/api/fill-transaction/";

function element(tag, text) {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
async function read(url, signal) {
  const source = url.startsWith(historyBase) ? "Jupiter" : url.startsWith(rpcBase) ? "Solana RPC" : "Recorded example";
  let response;
  try {response=await fetch(url,{signal,credentials:"omit",redirect:"error",cache:"no-store"});}
  catch (error) {if (signal.aborted) throw error; throw Error(source+" could not be reached.",{cause:error});}
  if (!response.ok) throw Error(source+" returned HTTP "+response.status+".");
  return response.text();
}

export function mountFillPanel(root, order, example=false) {
  const button=element("button","Verify fill on Solana");
  const replay=element("button","Replay recorded example");
  const output=element("div","");
  button.type=replay.type="button";
  replay.hidden=true;
  output.setAttribute("role","status");
  root.replaceChildren(button,replay,output);
  let current;
  async function check(recorded) {
    if (current) return;
    const controller=new AbortController();
    current=controller;
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]);
    button.disabled=replay.disabled=true;
    const source=(example || recorded) ? "Public Jupiter example · " : "";
    const label=source+(recorded ? "Recorded replay" : "Live verification");
    output.replaceChildren(element("p",label+" · Checking fill…"));
    try {
      const verify=await loadVerifier(signal);
      let history,raw,recordedAt;
      if (recorded) {
        raw=await read("/evidence/jupiter-fill.json",signal);
        const fixture=JSON.parse(raw);
        if (fixture.order!==publicOrder) throw Error("Recording belongs to a different order.");
        recordedAt=fixture.recordedAt;
      } else {
        history=await read(historyBase+encodeURIComponent(order),signal);
      }
      const prefix='{"order":'+JSON.stringify(order)+',"history":'+history;
      let result=verify(recorded ? raw : prefix+"}");
      if (result.kind==="Fetch") {
        const rpc=await read(rpcBase+result.detail.signature,signal);
        result=verify(prefix+',"rpc":'+rpc+"}");
      }
      if (result.kind==="Unavailable") throw Error(result.detail);
      signal.throwIfAborted();
      output.replaceChildren(element("p",label+(recorded ? " · captured "+recordedAt : "")+" · Solana mainnet-beta"));
      if (result.kind==="Verified") {
        const d=result.detail;
        output.append(element("strong",d.status==="partially_filled" ? "Partial fill verified" : "Fill verified"),
          element("p","Jupiter history · Latest fill (event "+(d.event_index+1)+") · "+d.status.replaceAll("_"," ")+(d.filled_contracts ? " · "+d.filled_contracts+" contracts filled" : "")),
          element("p","Order · "+d.order),
          element("p","Solana RPC · Finalized, successful · "+d.instruction+" · Slot "+d.slot),
          element("p","Network fee for the entire transaction · "+d.fee+" lamports"));
        const link=element("a","View fill transaction in Solana Explorer");
        link.href="https://explorer.solana.com/tx/"+d.signature;
        link.target="_blank";link.rel="noopener noreferrer";
        output.append(link);
      } else {
        const heading={NoFill:"Jupiter has not reported a fill yet.",Mismatch:"Evidence mismatch.",Unsupported:"Unsupported fill.",Invalid:"Invalid source data."};
        output.append(element("p",(heading[result.kind] || "Verification unavailable.")+" "+(result.detail || "")));
      }
      button.textContent="Verify fill on Solana";
      replay.hidden=true;
    } catch (error) {
      if (controller.signal.aborted) return;
      output.replaceChildren(element("p",label+" · "+(signal.aborted ? "Request timed out." : error.message)));
      button.textContent="Retry";
      replay.hidden=false;
    } finally {
      if (current===controller) {current=undefined; button.disabled=replay.disabled=false;}
    }
  }
  button.onclick=()=>check(false);
  replay.onclick=()=>check(true);
  return ()=>{current?.abort();current=undefined;root.replaceChildren();};
}
