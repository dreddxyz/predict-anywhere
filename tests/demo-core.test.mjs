import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_POSTS, START_BALANCE, QUOTE_TTL, matchSample, parseUsdc, decimal, makeQuote, decideQuote, externalMarketUrl } from "../public/demo-core.mjs";

test("sample matcher requires the observed asset, outcome, threshold and time frame", () => {
  const { text } = SAMPLE_POSTS[0];
  assert.equal(matchSample(text)?.id, "sample-sol-close");
  assert.equal(matchSample(SAMPLE_POSTS[1].text)?.id, "sample-fed-cut");
  assert.equal(matchSample(SAMPLE_POSTS[2].text), null);
  for (const [from, to] of [["June", "December"], ["200", "250"], ["above", "below"]]) {
    assert.equal(matchSample(text.replace(from, to)), null);
  }
});

test("USDC parsing and output preserve exact millionths", () => {
  for (const [amount, units, display] of [["1.005", 1_005_000n, "1.005"], ["00.000001", 1n, "0.000001"], ["10.00", 10_000_000n, "10"]]) {
    assert.equal(parseUsdc(amount), units); assert.equal(decimal(units), display);
  }
  for (const value of ["", "0", "0.0000001", "1e2", "1,50", "-1", "+1", "10USDC", "Infinity"]) assert.throws(() => parseUsdc(value));
  assert.equal(decimal(0n), "0");
});

test("each outcome uses its own price, caps loss and conserves the demo wallet", () => {
  const market = matchSample(SAMPLE_POSTS[0].text);
  const yes = makeQuote(market, "YES", "10", START_BALANCE, 1000);
  const no = makeQuote(market, "NO", "10", START_BALANCE, 1000);
  assert.equal(yes.shares, 15_625_000n); assert.equal(yes.cost, 10_000_000n);
  assert.equal(no.shares, 27_777_777n); assert.equal(no.cost, 10_000_000n);
  assert.equal(yes.expiresAt, 1000 + QUOTE_TTL);
  assert.deepEqual(decideQuote(yes, START_BALANCE, false, 1200), { status: "rejected", balance: START_BALANCE });
  assert.deepEqual(decideQuote(yes, START_BALANCE, true, 1200), { status: "confirmed", balance: 90_000_000n });
  assert.deepEqual(decideQuote(yes, START_BALANCE, true, yes.expiresAt), { status: "expired", balance: START_BALANCE });
  assert.throws(() => makeQuote(market, "YES", "100.000001", START_BALANCE, 1000), /balance/);
  assert.throws(() => makeQuote(market, "maybe", "1", START_BALANCE, 1000), /outcome/);
  assert.throws(() => makeQuote({ yesCents: NaN }, "YES", "1", START_BALANCE, 1000), /Price/);
});

test("market handoff requires an HTTPS URL without embedded credentials", () => {
  const venue = "https://jup.ag/prediction/example";
  assert.equal(externalMarketUrl(venue), venue);
  for (const other of ["https://example.test/prediction/id", "https://jup.ag/swap", venue + "?redirect=elsewhere"]) assert.equal(externalMarketUrl(other), null);
  for (const src of ["javascript:alert(1)", "data:text/html,hi", "http://example.test", "https://u:p@example.test", null, "/relative"]) assert.equal(externalMarketUrl(src), null);
});
