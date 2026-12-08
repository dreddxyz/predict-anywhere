import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {verifierFor} from "../public/fill-verifier.js";

const historical="DPNEds3S9juVWpSSvZ31ykqksJebQ7ZxhYRdG9EHiKtw";
const order=process.argv[2] ?? historical;
const bytes=await readFile(new URL("../dist/verify/fill_verifier.wasm",import.meta.url));
const {instance}=await WebAssembly.instantiate(bytes);
const verify=verifierFor(instance);
async function read(url,options) {
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(12000)});
  assert.ok(response.ok,new URL(url).hostname+" HTTP "+response.status);
  return response.text();
}
const history=await read("https://api.jup.ag/prediction/v1/orders/status/"+encodeURIComponent(order));
const input='{"order":'+JSON.stringify(order)+',"history":'+history;
let result=verify(input+"}");
if(result.kind==="Fetch") {
  const rpc=await read("https://api.mainnet-beta.solana.com",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getTransaction",params:[result.detail.signature,{encoding:"json",commitment:"finalized",maxSupportedTransactionVersion:0}]})});
  result=verify(input+',"rpc":'+rpc+"}");
}
console.log(JSON.stringify(result));
if(order===historical) {
  assert.equal(result.kind,"Verified");
  assert.equal(result.detail.slot,"477505083");
  assert.equal(result.detail.fee,"11869");
}
if(!["Verified","NoFill"].includes(result.kind)) process.exitCode=1;
