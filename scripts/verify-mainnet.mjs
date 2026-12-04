import assert from "node:assert/strict";

// Fixed, public market activity used for the demo. No wallet access is required.
const order = "DPNEds3S9juVWpSSvZ31ykqksJebQ7ZxhYRdG9EHiKtw";
const signature = "J3aSPA2aojQpXJy4nagLizEP7qSKxtMihWrNMgw9yd3mAZv38WSR8ow12Niqhaf6fPws53FcPhTY8RHhfTYMXJm";
const slot = 477505083;
const endpoint = "https://api.mainnet-beta.solana.com";
async function get(url, options = {}) {
  const response = await fetch(url, {...options, signal: AbortSignal.timeout(12000)});
  assert.equal(response.status, 200, "HTTP error from " + new URL(url).hostname);
  return response.json();
}
const [orderState, rpc] = await Promise.all([
  get("https://api.jup.ag/prediction/v1/orders/status/" + order),
  get(endpoint, {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
    jsonrpc:"2.0",id:1,method:"getTransaction",params:[signature,{encoding:"json",commitment:"finalized",maxSupportedTransactionVersion:0}]
  })})
]);
assert.equal(orderState.orderPubkey, order);
const fill = orderState.history.find(e => e.eventType === "order_filled" && e.signature === signature);
assert.ok(fill, "Provider has no fill event with the recorded signature");
assert.ok(!rpc.error && rpc.result?.meta, "Finalized transaction unavailable");
const tx = rpc.result;
assert.ok(tx.meta.logMessages.includes("Program log: Instruction: FillBuyOrder2"));
assert.ok(tx.meta.logMessages.includes("Program 3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp success"));
assert.ok(tx.meta.postTokenBalances.some(b => b.mint === "JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD" && b.uiTokenAmount.decimals === 6));
assert.equal(tx.meta.err, null);
assert.equal(tx.slot, slot);
assert.ok(tx.transaction.signatures.includes(signature));
const loaded = tx.meta.loadedAddresses;
const keys = [...tx.transaction.message.accountKeys, ...(loaded?.writable ?? []), ...(loaded?.readonly ?? [])];
assert.ok(keys.includes(order), "Transaction does not reference the reported order account");
console.log(JSON.stringify({cluster:"mainnet-beta", slot, providerEvent:fill.status, networkFeeLamports:tx.meta.fee, explorer:"https://explorer.solana.com/tx/" + signature}));

