import {fillTransactions} from "./fill-transaction.mjs";

const JUPITER = 'https://api.jup.ag/prediction/v1/';
const MARKET_LIMIT = 40;
const CACHE_MS = 15_000;
const WINDOW_MS = 60_000;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const ALIASES = new Map([['btc', 'bitcoin'], ['eth', 'ethereum'], ['sol', 'solana'], ['fed', 'federal']]);
const STOP_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'is', 'of', 'on', 'or', 'the', 'to', 'will']);

function topics(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => !STOP_WORDS.has(word)).map(word => ALIASES.get(word) ?? word);
}

function cents(microUsd) {
  if (!Number.isInteger(microUsd) || microUsd <= 0 || microUsd >= 1_000_000) return null;
  return microUsd / 10_000;
}

function eventVolume(value) {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)) return null;
  // Display-only USD. Keep token amounts out of all transaction paths.
  return Number(value) / 1_000_000;
}

/** @returns {import('../types/market.d.ts').Market[]} */
function eventMarkets(event, observedAt) {
  if (event?.isActive !== true || !Array.isArray(event.markets) ||
      typeof event.eventId !== 'string' || !ID.test(event.eventId)) return [];
  if (typeof event.metadata?.title !== 'string') return [];
  const eventTitle = event.metadata.title.trim();
  if (!eventTitle || eventTitle.length > 512) return [];
  const volume = eventVolume(event.volumeUsd);
  /** @type {import('../types/market.d.ts').Market[]} */
  const rows = [];
  for (const market of event.markets) {
    if (market?.status !== 'open' || market.result != null || market.provider !== 'polymarket') continue;
    if (typeof market.marketId !== 'string' || !ID.test(market.marketId)) continue;
    if (market.outcomes?.[0] !== 'Yes' || market.outcomes?.[1] !== 'No' || market.outcomes.length !== 2) continue;
    if (!Number.isSafeInteger(market.closeTime)) continue;
    if (market.openTime != null && (!Number.isSafeInteger(market.openTime) || market.openTime * 1_000 > observedAt)) continue;
    const closeMs = market.closeTime * 1_000;
    if (closeMs <= observedAt || closeMs > 8.64e15) continue;
    const yesCents = cents(market.pricing?.buyYesPriceUsd);
    const noCents = cents(market.pricing?.buyNoPriceUsd);
    if (yesCents === null || noCents === null) continue;
    if (typeof market.title !== 'string' || !market.title.trim() || market.title.length > 512) continue;
    if (typeof market.rulesPrimary !== 'string' || !market.rulesPrimary.trim()) continue;
    const rules = [market.rulesPrimary, market.rulesSecondary].filter(x => typeof x === 'string' && x.trim()).join('\n\n');
    if (rules.length > 25_000) continue;
    const contract = market.title.trim();
    const title = contract.toLowerCase() === eventTitle.toLowerCase() ? eventTitle : eventTitle + ' · ' + contract;
    rows.push({
      id: market.marketId, eventId: event.eventId, title, eventTitle, contract, yesCents, noCents,
      closeTime: new Date(closeMs).toISOString(),
      rules, sourceUrl: 'https://jup.ag/prediction/' + event.eventId, volume,
      updatedAt: new Date(observedAt).toISOString()
    });
  }
  return rows;
}

// Keep a single high-volume event with many outcomes from crowding out the others.
export function normalizeEvents(data, observedAt, query = '') {
  const keywords = new Set(topics(query));
  const groups = data.map(event => eventMarkets(event, observedAt)).map(group =>
    query ? group.filter(row => topics(row.title).some(word => keywords.has(word))) : group);
  const markets = [];
  const seen = new Set();
  for (let i = 0; groups.some(group => group.length > i) && markets.length < MARKET_LIMIT; i++) {
    for (const group of groups) {
      const market = group[i];
      if (!market || seen.has(market.id)) continue;
      markets.push(market);
      seen.add(market.id);
      if (markets.length === MARKET_LIMIT) break;
    }
  }
  return markets;
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: {
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers
  } });
}

async function loadMarkets(query, apiKey, fetchImpl, now) {
  const upstream = new URL(query ? 'events/search' : 'events', JUPITER);
  upstream.searchParams.set('provider', 'polymarket');
  upstream.searchParams.set('includeMarkets', 'true');
  if (query) {
    upstream.searchParams.set('query', query);
    upstream.searchParams.set('limit', '8');
  } else {
    upstream.searchParams.set('filter', 'trending');
    upstream.searchParams.set('start', '0');
    upstream.searchParams.set('end', '8');
  }
  const headers = { accept: 'application/json' };
  if (apiKey) headers['x-api-key'] = apiKey;
  const signal = AbortSignal.timeout(7_000);
  try {
    const result = await fetchImpl(upstream, { headers, signal, redirect: 'manual' });
    if (result.status === 429) return { error: 'Jupiter is rate-limiting requests. Try again shortly.', status: 429, retry: 60 };
    if (result.status === 403 || result.status === 451) return { error: 'Jupiter denied access to market data.', status: result.status };
    if (!result.ok) return { error: 'Jupiter market data is temporarily unavailable.', status: 502 };
    const payload = await result.json();
    if (!Array.isArray(payload?.data)) return { error: 'Jupiter returned unexpected market data.', status: 502 };
    const fetched = now();
    return { markets: normalizeEvents(payload.data, fetched, query), fetched };
  } catch {
    return signal.aborted ? { error: 'Jupiter took too long to respond.', status: 504 } :
      { error: 'Jupiter market data could not be read.', status: 502 };
  }
}

export function createWorker(fetchImpl = fetch, now = Date.now) {
  // These small per-isolate caches reduce anonymous API traffic. Jupiter's own
  // limits still apply across isolates and to requests sharing an egress IP.
  const fillLookup = fillTransactions(fetchImpl, now);
  // Only completed data can outlive a workerd request. An in-flight promise
  // can become permanently unresolvable when its originating client leaves.
  const cache = new Map();
  let searchSequence = 0;
  let fetchTimes = [];
  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response(null, { status: 404 });
      if (url.pathname.startsWith('/api/fill-transaction/')) return fillLookup(request,env.SOLANA_READ_RPC_URL);
      if (url.pathname !== '/api/markets') return json({ error: 'Unknown API route.' }, 404);
      if (request.method !== 'GET') return json({ error: 'Use GET.' }, 405, { allow: 'GET' });
      const raw = url.searchParams.get('q') ?? '';
      // eslint-disable-next-line no-control-regex -- reject control characters in incoming queries.
      if (raw.length > 100 || /[\u0000-\u001f\u007f]/.test(raw)) return json({ error: 'Use a topic of up to 100 characters.' }, 400);
      const query = raw.trim().replace(/\s+/gu, ' ').toLowerCase();
      const current = now();
      let data = cache.get(query);
      if (!data || current - data.fetched >= CACHE_MS) {
        fetchTimes = fetchTimes.filter(t => current - t < WINDOW_MS);
        if (fetchTimes.length >= 24) return json({ error: 'Too many market searches. Try again shortly.' }, 429, { 'retry-after': '60' });
        fetchTimes.push(current);
        const sequence = ++searchSequence;
        data = await loadMarkets(query, env.JUPITER_API_KEY, fetchImpl, now);
        if (data.markets && sequence > (cache.get(query)?.sequence ?? 0)) {
          cache.delete(query);
          if (cache.size >= 24) cache.delete(cache.keys().next().value);
          cache.set(query, { ...data, sequence });
        }
      }
      if (data.error) return json({ error: data.error }, data.status, data.retry ? { 'retry-after': String(data.retry) } : {});
      const at = now();
      return json({ provider: 'Jupiter Predict', markets: data.markets.filter(market => Date.parse(market.closeTime) > at) });
    }
  };
}

export default createWorker();
