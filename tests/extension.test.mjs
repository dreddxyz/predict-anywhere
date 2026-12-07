import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../extension/buzzwords.js";
import "../extension/market.js";

const { topic, publicFeed, rank, sourceURL, companionOrigin, localOrigin, defaultOrigin, validMarket } = globalThis.PredictMarkets;
const base = {
  id: "fixture-101", title: "Will Bitcoin exceed $100,000 by December 2028?",
  yesCents: 63.42, noCents: 38.1, closeTime: "2028-12-31T23:59:59Z",
  sourceUrl: "https://jup.ag/prediction/FIXTURE-101", updatedAt: "2028-01-02T00:00:00Z"
};
const now = Date.parse("2028-01-02T00:00:00Z");
test("manual searches produce a bounded topic, removing links and usernames", () => {
  assert.equal(topic("@person reports BTC may reach $100k according to https://example.com/hidden"), "bitcoin");
  assert.equal(topic("https://example.com/hidden @username"), "");
  assert.ok(topic("longkeyword".repeat(100)).length <= 80);
});
test("buzzwords and cashtags keep post order, ignore URL and handle text, and require a matching title", () => {
  const {postTopics, matchesTopic} = globalThis.PredictMarkets;
  assert.deepEqual(postTopics("airdrop Claude AI"), ["airdrop","claude","ai","anthropic"]);
  assert.deepEqual(postTopics("claude’s getting a little too comfortable"), ["claude","anthropic"]);
  assert.deepEqual(postTopics("launch $backpay today 17:00 utc get in the queue to claim $ backpay.cash/claim"), ["backpay"]);
  assert.deepEqual(postTopics("https://foo.test/bitcoin @claude foo.xyz?topic=airdrop #ETH then $BTC"), ["ethereum","bitcoin"]);
  assert.deepEqual(postTopics("liquid restaking on EigenLayer, then $NEWTICKER"), ["restaking","eigenlayer","newticker"]);
  assert.deepEqual(postTopics("Jito validators test Firedancer and Alpenglow"), ["jito","validator","firedancer","alpenglow"]);
  assert.deepEqual(postTopics("FreshProtocol launches $FRESH at 17:00 UTC"), ["freshprotocol","fresh"]);
  assert.deepEqual(postTopics("клод и ИИ"), ["claude","ai","anthropic"]);
  assert.deepEqual(postTopics("@claude https://example.com/bitcoin"), []);
  assert.ok(matchesTopic("Next Claude Opus released by January?", "claude"));
  assert.ok(matchesTopic("Will there be an artificial intelligence IPO?", "ai"));
  assert.equal(matchesTopic("Rail strike in December?", "ai"), false);
  assert.equal(matchesTopic("What price will Bitcoin hit?", "backpay"), false);
});
test("public post routes exclude private messaging on full loads and SPA navigation", () => {
  for (const route of ["/home", "/alice", "/alice/status/12345", "/search?q=x"]) assert.ok(publicFeed("https://x.com" + route));
  for (const route of ["/messages/123", "/i/chat", "/i/dm/5", "/i/grok", "/settings/profile", "/compose/post", "/notifications"]) assert.equal(publicFeed("https://x.com" + route), false);
  assert.equal(publicFeed("https://x.com.example/home"), false);
});
test("only the chosen local or Workers origin can be configured", () => {
  assert.equal(companionOrigin(localOrigin), localOrigin);
  assert.equal(companionOrigin(defaultOrigin + "/"), defaultOrigin);
  for (const bad of ["https://example.com", "https://demo.team.workers.dev", defaultOrigin + "/path", "https://user:pass@demo.workers.dev", "https://demo.workers.dev.evil.test", "http://127.0.0.1:8000"]) assert.equal(companionOrigin(bad), null);
});
test("provider links must be verified Jupiter event URLs", () => {
  assert.equal(sourceURL(base.sourceUrl), base.sourceUrl);
  for (const url of ["https://jup.ag.evil.test/prediction/X", "javascript:void(0)", "https://user@jup.ag/prediction/X", "https://jup.ag/unknown"]) assert.equal(sourceURL(url), null);
});
test("automatic matches reject expired markets, mismatched thresholds and deadlines", () => {
  const post = "BTC could exceed $100k by December 2028";
  const list = [base, {...base, title: "Will Bitcoin exceed $200k by December 2028?"},
    {...base, title: "Will Bitcoin exceed $100k by June 2028?"}, {...base, title: "Will Bitcoin stay below $100k by December 2028?"},
    {...base, title: "Will Bitcoin exceed $100k?", closeTime: "2028-06-30T00:00:00Z"},
    {...base, closeTime: "2027-01-01T00:00:00Z"}, {...base, sourceUrl: "http://example.test/"}];
  assert.deepEqual(rank(post, list, now).map(m => m.market), [base]);
  assert.equal(rank("Ethereum ETF approval", [base], now).length, 0);
});
test("Jupiter arrow thresholds are compared against the value in the headline", () => {
  const titles = ["What price will Solana hit in 2028? · ↓ 60", "What price will Solana hit in 2028? · ↑ 600", "What price will Solana hit in 2028? · ↑ 200"];
  assert.deepEqual(rank("SOL above $200 by the end of 2028", titles.map(title => ({...base, title})), now).map(r => r.market.title), [titles[2]]);
});
test("fractional and independent outcome prices survive validation; expired or malformed cards do not", () => {
  assert.ok(validMarket(base, now));
  assert.ok(validMarket({...base, yesCents: null}, now));
  assert.equal(Boolean(validMarket({...base, yesCents: -1}, now)), false);
  assert.equal(Boolean(validMarket({...base, noCents: "25"}, now)), false);
  assert.equal(Boolean(validMarket({...base, closeTime: null}, now)), false);
});
test("MV3 loads every declared script and uses narrow install permissions", async () => {
  const root = new URL("../extension/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.host_permissions, [defaultOrigin + "/*", "http://127.0.0.1/*"]);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.ok(!manifest.permissions.includes("tabs"));
  const scripts = manifest.content_scripts.flatMap(rule => rule.js);
  for (const file of [...scripts, manifest.side_panel.default_path, manifest.background.service_worker]) {
    assert.ok((await readFile(new URL(file, root))).length > 0);
  }
});

