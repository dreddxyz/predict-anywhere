import { readFile } from "node:fs/promises";
import "../extension/buzzwords.js";
import "../extension/market.js";

// External-validity check. Keep abstentions visible when phrasing differs from the title.
const catalog = JSON.parse(await readFile(new URL("../tests/catalog-2026-12-04.json",import.meta.url),"utf8"));
const samples = [
  ["Will SOL trade below $60 in 2026?", "POLY-701578"],
  ["SOL below $40 before the end of 2026?", "POLY-701579"],
  ["Can Solana set a new all time high by December 31, 2026?", "POLY-951218"],
  ["Could the Fed announce a 25 bps increase in December?", "POLY-3215008"],
  ["The Fed could raise its rate by a quarter point this December", "POLY-3215008"],
  ["Might the Fed leave rates unchanged at the December meeting?", "POLY-3215007"],
  ["Will Arsenal and Real Madrid both score in their game?", "POLY-7459136"],
  ["Will Arsenal score against Chelsea?", null],
  ["Tottenham Hotspur FC vs. Arsenal FC match preview", null],
  ["Could Solana fall below $75 in 2026?", null],
  ["Fed speakers meet in December", null],
  ["Solana network fees are down", null]
];
let correct = 0, wrong = 0, missed = 0, abstained = 0;
for (const [post, expected] of samples) {
  const match = globalThis.PredictMarkets.rank(post,catalog,Date.parse("2026-12-04T20:00:00Z"))[0]?.market.id ?? null;
  if (match && match === expected) correct++;
  else if (match) wrong++;
  else if (expected) missed++;
  else abstained++;
  console.log(JSON.stringify({post,expected,match}));
}
console.log(JSON.stringify({correct,wrong,missed,abstained,total:samples.length}));

