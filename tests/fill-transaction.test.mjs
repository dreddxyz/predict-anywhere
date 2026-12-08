import test from "node:test";
import assert from "node:assert/strict";
import {createWorker} from "../worker/index.mjs";

test("fill archive route fixes the RPC method, cluster, commitment and version",async()=>{
  const signature="1".repeat(64), origin="https://example.test/api/fill-transaction/";
  let calls=0;
  const worker=createWorker(async(url,init)=>{
    calls++;
    assert.equal(url,"https://api.mainnet-beta.solana.com/");
    assert.equal(init.method,"POST");
    assert.deepEqual(JSON.parse(init.body).params,[signature,{encoding:"json",commitment:"finalized",maxSupportedTransactionVersion:0}]);
    assert.equal(JSON.parse(init.body).method,"getTransaction");
    assert.ok(init.signal instanceof AbortSignal);
    return new Response('{"result":{"meta":{"fee":18446744073709551615}}}');
  });
  assert.equal((await worker.fetch(new Request(origin+signature,{method:"POST"}))).status,405);
  assert.equal((await worker.fetch(new Request(origin+"invalid"))).status,400);
  assert.equal((await worker.fetch(new Request(origin+signature+"?method=other"))).status,400);
  const tx=await worker.fetch(new Request(origin+signature));
  assert.equal(await tx.text(),'{"result":{"meta":{"fee":18446744073709551615}}}');
  assert.equal(calls,1);
});

test("uses only the archive configured by the operator and preserves provider refusal",async()=>{
  let called=0;
  const worker=createWorker(async(url)=>{
    called++;
    assert.equal(url,"https://archive.example/read");
    return new Response(null,{status:403});
  });
  const request=new Request("https://example.test/api/fill-transaction/"+"1".repeat(64));
  assert.equal((await worker.fetch(request,{SOLANA_READ_RPC_URL:"http://archive.example/read"})).status,503);
  assert.equal((await worker.fetch(request,{SOLANA_READ_RPC_URL:"https://archive.example/read"})).status,403);
  assert.equal(called,1);
});
