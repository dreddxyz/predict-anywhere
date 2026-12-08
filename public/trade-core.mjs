export const mints = Object.freeze({
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  JupUSD: "JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD"
});
export const publicKey = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function microAmount(text) {
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(text)) throw new Error("Enter an amount with up to six decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const n = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  if (n < 5000000n || n > 18446744073709551615n) throw new Error("Enter at least 5 and an amount within the token limit.");
  return n.toString();
}
export function units(value) {
  const n = BigInt(value);
  return (n / 1000000n).toString() + ("." + (n % 1000000n).toString().padStart(6,"0")).replace(/0+$/, "").replace(/\.$/, "");
}
function matchesTerms(o, intent) {
  return o?.marketId === intent.marketId && o.isYes === intent.isYes && o.isBuy === true &&
    [o.contractsMicro,o.estimatedTotalFeeUsd,o.orderCostUsd,o.maxBuyPriceUsd].every(
      v => typeof v === "string" && /^\d{1,20}$/.test(v)) &&
    BigInt(o.contractsMicro) > 0n && BigInt(o.orderCostUsd) > 0n &&
    BigInt(o.orderCostUsd) <= BigInt(intent.depositAmount) &&
    BigInt(o.estimatedTotalFeeUsd) <= BigInt(o.orderCostUsd) &&
    BigInt(o.maxBuyPriceUsd) > 0n && BigInt(o.maxBuyPriceUsd) <= 1000000n;
}
export function validatePreview(build, intent) {
  const o = build?.order;
  if (!matchesTerms(o,intent) || build.transaction !== null || build.txMeta !== null ||
      o.orderPubkey !== null || typeof o.payoutUsd !== "string" || !/^\d{1,20}$/.test(o.payoutUsd) ||
      BigInt(o.payoutUsd) !== BigInt(o.contractsMicro)) {
    throw Error("Jupiter could not verify these preview terms. Request a fresh quote.");
  }
  return o;
}
export function validateBuild(build, intent) {
  const o = build?.order;
  if (!matchesTerms(o,intent) || o.userPubkey !== intent.ownerPubkey ||
      !publicKey.test(o.orderPubkey ?? "") || !Array.isArray(build.requiredSigners) || !build.requiredSigners.includes(intent.ownerPubkey) ||
      !build.transaction || !build.txMeta?.blockhash || build.execution?.context?.type !== "create_order") {
    throw new Error("Jupiter did not return a signable quote matching this order.");
  }
}
