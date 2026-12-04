export const SAMPLE_POSTS = [
  {
    topic: "Solana",
    author: "Network Desk",
    handle: "@networkdesk",
    initials: "ND",
    text: "The level on my Solana watchlist is $200. Can SOL close above it on June 30, 2027?",
  },
  {
    topic: "Monetary policy",
    author: "Macro Notes",
    handle: "@macronotes",
    initials: "MN",
    text: "The next question for the Fed is a rate cut at its June 2027 meeting. What would it take to get one?",
  },
  {
    topic: "Community",
    author: "Builder Journal",
    handle: "@builderjournal",
    initials: "BJ",
    text: "Packed room at the local Solana builders meetup. Spent the evening swapping debugging stories.",
  },
];

/** @typedef {"YES" | "NO"} Outcome */
/** @typedef {{id:string, title:string, yesCents:number, noCents:number, ends:string, history:number[], terms:RegExp[], reason:string, rules:string}} SampleMarket */
/** @typedef {{marketId:string, outcome:Outcome, cents:number, shares:bigint, cost:bigint, expiresAt:number}} DemoQuote */

/** @type {SampleMarket[]} */
const SAMPLE_MARKETS = [
  {
    id: "sample-sol-close",
    title: "Will SOL close above $200 on June 30, 2027?",
    history: [42,45,43,48,47,51,50,53,49,55,57,54,60,58,62,60,64],
    yesCents: 64,
    noCents: 36,
    ends: "Jun 30, 2027",
    terms: [/\b(sol|solana)\b/, /\$200\b/, /\bclose above\b/, /\bjune 30,? 2027\b/],
    reason: "The post specifies SOL, the $200 closing threshold and the June 30 observation date.",
    rules: "This sample resolves YES if the final SOL/USD minute candle on Coinbase for June 30, 2027 UTC closes strictly above $200. Otherwise it resolves NO.",
  },
  {
    id: "sample-fed-cut",
    title: "Will the Fed cut rates at its June 2027 meeting?",
    history: [55,53,54,50,52,48,46,49,45,47,44,40,42,39,41,43],
    yesCents: 43,
    noCents: 57,
    ends: "June 2027 meeting",
    terms: [/\b(fed|federal reserve)\b/, /\brate cut\b/, /\bjune 2027\b/, /\bmeeting\b/],
    reason: "The central bank, rate decision and meeting month match the sample market terms.",
    rules: "This sample resolves YES if the upper bound of the federal funds target range falls at the scheduled June 2027 FOMC meeting, compared with the immediately preceding range. Otherwise it resolves NO.",
  },
];

/** @param {string} text */
export function matchSample(text) {
  const normalized = String(text).toLowerCase().replace(/\s+/g, " ").trim();
  return SAMPLE_MARKETS.find(market => market.terms.every(term => term.test(normalized))) ?? null;
}

const UNIT = 1_000_000n;
export const START_BALANCE = 100n * UNIT;
export const QUOTE_TTL = 60_000;

/** @param {unknown} value */
export function parseUsdc(value) {
  if (typeof value !== "string" || !/^\d{1,8}(?:\.\d{1,6})?$/.test(value)) {
    throw new Error("Enter a USDC amount with up to 6 decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  const units = BigInt(whole) * UNIT + BigInt(fraction.padEnd(6, "0"));
  if (units <= 0n) throw new Error("Enter an amount above zero.");
  return units;
}

/** @param {bigint} units */
export function decimal(units) {
  const fraction = (units % UNIT).toString().padStart(6, "0").replace(/0+$/, "");
  return (units / UNIT).toString() + (fraction ? "." + fraction : "");
}

/**
 * @param {Pick<SampleMarket, "id" | "yesCents" | "noCents">} market
 * @param {Outcome} outcome
 * @param {string} amount
 * @param {bigint} balance Practice USDC in millionths.
 * @param {number} now Epoch milliseconds.
 * @returns {DemoQuote}
 */
export function makeQuote(market, outcome, amount, balance, now) {
  if (!["YES", "NO"].includes(outcome)) throw new Error("Select an outcome.");
  const cents = outcome === "YES" ? market.yesCents : market.noCents;
  if (!Number.isInteger(cents) || cents < 1 || cents > 99) throw new Error("Price unavailable.");
  const budget = parseUsdc(amount);
  if (budget > balance) throw new Error("This amount exceeds your demo balance.");
  const price = BigInt(cents);
  const shares = budget * 100n / price;
  const cost = (shares * price + 99n) / 100n;
  return { marketId: market.id, outcome, cents, shares, cost, expiresAt: now + QUOTE_TTL };
}

/**
 * @param {DemoQuote | null} quote
 * @param {bigint} balance
 * @param {boolean} approved
 * @param {number} now
 * @returns {{status:"expired" | "rejected" | "confirmed", balance:bigint}}
 */
export function decideQuote(quote, balance, approved, now) {
  if (!quote || now >= quote.expiresAt) return { status: "expired", balance };
  if (!approved) return { status: "rejected", balance };
  if (quote.cost > balance) throw new Error("This amount exceeds your demo balance.");
  return { status: "confirmed", balance: balance - quote.cost };
}

/** @param {string} value */
export function externalMarketUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === "https://jup.ag" && !url.username && !url.password && !url.search && !url.hash &&
        /^\/prediction\/[a-z\d_-]+\/?$/i.test(url.pathname)) return url.href;
  } catch {
    // Missing or malformed source URLs cannot be opened.
  }
  return null;
}
