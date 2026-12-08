import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorker, normalizeEvents } from '../worker/index.mjs';

const now = Date.parse('2026-12-04T12:00:00Z');
const market = {
  marketId: 'POLY-test', title: 'Test outcome', provider: 'polymarket', status: 'open', result: null,
  rulesPrimary: 'The result uses the published closing value.', rulesSecondary: 'The correction window is one day.',
  closeTime: now / 1000 + 60, pricing: { buyYesPriceUsd: 454000, buyNoPriceUsd: 552000 }, outcomes: ['Yes', 'No']
};
const event = {
  eventId: 'POLY-event', isActive: true, metadata: { title: 'A test event?' },
  volumeUsd: '54537001', markets: [market]
};
const req = (path = '/api/markets') => new Request('https://example.test' + path);
const answer = (rows = [event]) => Response.json({ data: rows });

test('preserves independent buy offers and rules, expresses event-wide volume in USD', () => {
  const [m] = normalizeEvents([event], now);
  assert.equal(m.yesCents, 45.4);
  assert.equal(m.noCents, 55.2);
  assert.equal(m.volume, 54.537001);
  assert.equal(m.updatedAt, new Date(now).toISOString());
  assert.equal(m.title, 'A test event? · Test outcome');
  assert.equal(m.sourceUrl, 'https://jup.ag/prediction/POLY-event');
  assert.equal(m.rules, market.rulesPrimary + '\n\n' + market.rulesSecondary);
});

test('discards malformed, unavailable, unreleased, expired, settled, and one-sided markets', () => {
  const invalid = [
    { pricing: {} }, { pricing: { ...market.pricing, buyNoPriceUsd: 0 } }, { result: 'yes' },
    { status: 'closed' }, { closeTime: now / 1000 }, { openTime: now / 1000 + 5 },
    { marketId: '../test' }, { provider: 'kalshi' }, { outcomes: ['Up', 'Down'] },
    { title: 420 }, { rulesPrimary: '' }
  ].map(patch => ({ ...market, ...patch }));
  assert.deepEqual(normalizeEvents([
    null, { ...event, eventId: '../bad' }, { ...event, isActive: false }, { ...event, metadata: { title: {} } },
    { ...event, markets: [null, ...invalid] }
  ], now), []);
});

test('returns a diversity of events and removes duplicate market IDs', () => {
  const a = { ...market, marketId: 'first' };
  const b = { ...market, marketId: 'second' };
  const other = { ...event, eventId: 'POLY-other', markets: [b, a] };
  const rows = normalizeEvents([{ ...event, markets: [a, market] }, other], now);
  assert.deepEqual(rows.map(m => m.id), ['first', 'second', market.marketId]);
});

test('rejects fuzzy substring-only search suggestions and accepts ticker aliases', () => {
  const btc = { ...event, metadata: { title: 'What price will Bitcoin hit?' } };
  assert.equal(normalizeEvents([btc], now, 'BTC')[0].id, market.marketId);
  assert.deepEqual(normalizeEvents([btc], now, 'xxbitcoinxx'), []);
});

test('calls the fixed search endpoint and passes an optional server-side key', async () => {
  const worker = createWorker(async (url, init) => {
    assert.equal(url.origin + url.pathname, 'https://api.jup.ag/prediction/v1/events/search');
    assert.equal(url.searchParams.get('query'), 'test event');
    assert.equal(url.searchParams.get('includeMarkets'), 'true');
    assert.equal(init.headers['x-api-key'], 'fixture');
    return answer();
  }, () => now);
  const response = await worker.fetch(req('/api/markets?q=Test%20%20Event'), { JUPITER_API_KEY: 'fixture' });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.provider, 'Jupiter Predict');
  assert.equal(body.markets[0].id, market.marketId);
  assert.equal(JSON.stringify(body).includes('fixture'), false);
});

test('a new search recovers when the previous request owner has disconnected', async () => {
  let calls = 0;
  let finishFirst;
  const worker = createWorker(async () => {
    if (++calls === 1) return new Promise(resolve => { finishFirst = resolve; });
    return answer();
  }, () => now);
  const first = worker.fetch(req('/api/markets?q=test'));
  // workerd may abandon the owner's I/O without ever settling its promise.
  // Let that old operation finish only after the new caller receives its own answer.
  let timer;
  try {
    const second = await Promise.race([
      worker.fetch(req('/api/markets?q=test')),
      new Promise((_,reject) => { timer = setTimeout(() => reject(new Error('New search still depends on disconnected caller')), 500); })
    ]);
    assert.equal((await second.json()).markets[0].id, market.marketId);
    assert.equal(calls, 2);
  } finally {
    clearTimeout(timer);
    finishFirst(answer([]));
    await first;
  }
  const cached = await worker.fetch(req('/api/markets?q=test'));
  assert.equal((await cached.json()).markets[0].id, market.marketId);
  assert.equal(calls, 2);
});

test('reuses completed searches, expires cached data and rechecks closing times', async () => {
  let time = now;
  let calls = 0;
  const worker = createWorker(async url => {
    calls++;
    assert.equal(url.pathname, '/prediction/v1/events');
    const nearClose = { ...market, closeTime: now / 1000 + 1 };
    return answer([{ ...event, markets: [nearClose] }]);
  }, () => time);
  await worker.fetch(req());
  await worker.fetch(req());
  assert.equal(calls, 1);
  time += 2_000;
  assert.deepEqual((await (await worker.fetch(req())).json()).markets, []);
  time += 20_000;
  await worker.fetch(req());
  assert.equal(calls, 2);
});

test('reports provider rejections and schema errors without disclosing upstream content', async () => {
  for (const [result, expected] of [[new Response('sensitive', { status: 429 }), 429],
    [new Response(null, { status: 403 }), 403], [new Response(null, { status: 503 }), 502],
    [Response.json({ events: [] }), 502], [new Response('html'), 502]]) {
    const worker = createWorker(async () => result, () => now);
    const response = await worker.fetch(req());
    assert.equal(response.status, expected);
    const body = await response.json();
    assert.equal(typeof body.error, 'string');
    assert.equal(JSON.stringify(body).includes('sensitive'), false);
    if (expected === 429) assert.equal(response.headers.get('retry-after'), '60');
  }
});

test('handles transport failures and recovers on an explicit retry', async () => {
  let calls = 0;
  const worker = createWorker(async () => {
    if (++calls === 1) throw new Error('test connection failure');
    return answer([]);
  }, () => now);
  assert.equal((await worker.fetch(req())).status, 502);
  assert.deepEqual((await (await worker.fetch(req())).json()).markets, []);
});

test('validates input and methods, and routes non-API paths to static assets', async () => {
  const worker = createWorker(() => assert.fail('Unexpected upstream request'));
  assert.equal((await worker.fetch(req('/api/markets?q=' + 'a'.repeat(101)))).status, 400);
  assert.equal((await worker.fetch(req('/api/markets?q=%00x'))).status, 400);
  assert.equal((await worker.fetch(new Request(req(), { method: 'POST' }))).status, 405);
  assert.equal((await worker.fetch(req('/api/orders'))).status, 404);
  const staticResponse = await worker.fetch(req('/'), { ASSETS: { fetch: () => new Response('asset') } });
  assert.equal(await staticResponse.text(), 'asset');
});

test('bounds distinct upstream queries per isolate and resets after the window', async () => {
  let time = now;
  const worker = createWorker(async () => answer([]), () => time);
  for (let i = 0; i < 24; i++) assert.equal((await worker.fetch(req('/api/markets?q=' + i))).status, 200);
  assert.equal((await worker.fetch(req('/api/markets?q=again'))).status, 429);
  time += 60_001;
  assert.equal((await worker.fetch(req('/api/markets?q=again'))).status, 200);
});
