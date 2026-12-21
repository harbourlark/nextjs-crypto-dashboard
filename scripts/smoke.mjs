// Live mainnet smoke test: builds if needed, starts next start on a free port and checks every route.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

const root = process.cwd();
const nextBin = join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const HLP_VAULT = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [nextBin, ...args], { stdio: 'inherit' });
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`next ${args[0]} exited ${code}`))));
  });
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function getJson(base, path) {
  const res = await fetch(base + path, { signal: AbortSignal.timeout(20_000) });
  assert(res.status === 200, `${path} returned ${res.status}`);
  return res.json();
}

async function expectBadRequest(base, path) {
  const res = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
  assert(res.status === 400, `expected 400 for ${path}, got ${res.status}`);
  const body = await res.json();
  assert(typeof body.error === 'string' && body.error.length > 0, `missing error message for ${path}`);
  return body.error;
}

async function waitForServer(base) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(base + '/api/health', { signal: AbortSignal.timeout(2_000) });
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('next start did not become ready');
}

async function readSse(base, path, wantTicks) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  const res = await fetch(base + path, { signal: controller.signal });
  assert(res.status === 200, `${path} returned ${res.status}`);
  assert((res.headers.get('content-type') ?? '').includes('text/event-stream'), 'stream is not text/event-stream');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const ticks = [];
  try {
    while (ticks.length < wantTicks) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const event = /^event: (.+)$/m.exec(frame)?.[1];
        const data = /^data: (.+)$/m.exec(frame)?.[1];
        if (event === 'mids' && data) ticks.push(JSON.parse(data));
        if (event === 'error' && data) throw new Error(`stream error: ${data}`);
      }
    }
  } finally {
    clearTimeout(timer);
    await reader.cancel().catch(() => undefined);
    controller.abort();
  }
  return ticks;
}

const checks = [];
function pass(name, detail) {
  checks.push(name);
  console.log(`PASS ${checks.length}. ${name}: ${detail}`);
}

async function main() {
  if (!existsSync(join(root, '.next', 'BUILD_ID'))) await run(['build']);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const exited = new Promise((resolve) => child.once('exit', resolve));

  try {
    await waitForServer(base);

    const home = await fetch(base + '/', { signal: AbortSignal.timeout(10_000) });
    assert(home.status === 200, `/ returned ${home.status}`);
    const html = await home.text();
    assert(html.includes('Hyperliquid') && html.includes('10 exchanges'), 'dashboard HTML missing expected heading');
    pass('GET /', `status 200, ${html.length} bytes`);

    const health0 = await getJson(base, '/api/health');
    assert(health0.status === 'ok' && health0.exchanges === 10, 'unexpected health response');
    pass('GET /api/health (cold)', `status ok, 10 exchanges, ${health0.cachedClients} cached clients`);

    const ex = await getJson(base, '/api/exchanges');
    assert(ex.count === 10 && ex.exchanges.length === 10, 'expected 10 exchanges');
    pass('GET /api/exchanges', ex.exchanges.map((e) => e.id).join(', '));

    const prices = await getJson(base, '/api/prices?symbol=BTC');
    assert(prices.tickers.length === 10, `expected 10/10 exchanges, got ${prices.tickers.length}: ${JSON.stringify(prices.errors)}`);
    assert(prices.analytics && prices.analytics.venueCount === 10 && prices.analytics.medianMidPrice > 0, 'missing analytics summary on /api/prices');
    pass('GET /api/prices (10/10)', `10/10 exchanges, min ${prices.min}, max ${prices.max}, spread ${prices.spreadBps} bps`);

    const subset = await getJson(base, '/api/prices?symbol=ETH&exchanges=hyperliquid,binance,hyperliquid');
    assert(subset.tickers.length === 2, `expected 2 deduplicated exchanges, got ${subset.tickers.length}`);
    pass('GET /api/prices (subset + dedupe)', `2/2 deduplicated exchanges (${subset.tickers.map((t) => t.exchange).join(', ')})`);

    const book = await getJson(base, '/api/orderbook?exchange=hyperliquid&symbol=ETH&depth=5');
    assert(book.bids.length === 5 && book.asks.length === 5, 'expected 5x5 levels');
    pass('GET /api/orderbook', `ETH bid ${book.bids[0].price} / ask ${book.asks[0].price}, ${book.spreadBps} bps, ${book.bids.length}x${book.asks.length} levels`);

    const perps = await getJson(base, '/api/hyperliquid/perps?coins=BTC,ETH,SOL,HYPE');
    const coins = perps.perps.map((p) => p.coin);
    assert(['BTC', 'ETH', 'SOL', 'HYPE'].every((c) => coins.includes(c)), 'missing perps');
    assert(perps.perps.every((p) => p.markPrice > 0 && Number.isFinite(p.fundingRateHourly) && p.openInterestUsd > 0), 'bad perp metrics');
    pass('GET /api/hyperliquid/perps', perps.perps.map((p) => `${p.coin} mark ${p.markPrice} f1h ${p.fundingRateHourly} APR ${p.fundingAprPercent}% OI $${Math.round(p.openInterestUsd / 1e6)}M`).join('; '));

    const candles = await getJson(base, '/api/hyperliquid/candles?coin=BTC&interval=1h&limit=12');
    assert(candles.candles.length === 12 && candles.coin === 'BTC', `expected 12 BTC candles, got ${candles.candles.length}`);
    pass('GET /api/hyperliquid/candles', `12 bars, last close ${candles.candles[11].close}`);

    const account = await getJson(base, `/api/hyperliquid/account?address=${HLP_VAULT}`);
    assert(account.accountValue > 0, 'HLP account value missing');
    pass('GET /api/hyperliquid/account', `HLP vault account value ${Math.round(account.accountValue).toLocaleString('en-GB')}, ${account.positions.length} positions`);

    const imbalance = await getJson(base, '/api/analytics/imbalance?exchange=hyperliquid&symbol=BTC&depth=10&levels=5');
    assert(imbalance.levelsEvaluated === 5 && Number.isFinite(imbalance.imbalanceRatio) && imbalance.weightedMidPrice > 0, 'bad order book imbalance response');
    pass('GET /api/analytics/imbalance', `BTC top-5 imbalance ${imbalance.imbalanceRatio} (${imbalance.dominantSide}), weighted mid ${imbalance.weightedMidPrice}`);

    const fundingExtremes = await getJson(base, '/api/hyperliquid/funding-extremes?minVolumeUsd=1000000&topN=3');
    assert(fundingExtremes.totalMarkets > 20 && fundingExtremes.highestPositive.length === 3 && fundingExtremes.mostNegative.length === 3, 'bad funding extremes response');
    pass('GET /api/hyperliquid/funding-extremes', `${fundingExtremes.qualifyingMarkets}/${fundingExtremes.totalMarkets} markets >= $1M vol, top +${fundingExtremes.highestPositive[0].coin} (${fundingExtremes.highestPositive[0].fundingAprPercent}% APR), low ${fundingExtremes.mostNegative[0].coin} (${fundingExtremes.mostNegative[0].fundingAprPercent}% APR)`);

    const healthWarm = await getJson(base, '/api/health');
    assert(healthWarm.cachedClients === 10, `expected 10 cached clients, got ${healthWarm.cachedClients}`);
    pass('GET /api/health (warm cache)', `10/10 Siebly SDK clients cached and reused`);

    const badCases = [
      '/api/prices?symbol=!!!',
      '/api/prices?symbol=BTC&exchanges=unknownex',
      '/api/orderbook?exchange=unknownex&symbol=BTC',
      '/api/orderbook?exchange=hyperliquid&symbol=BTC&depth=999',
      '/api/hyperliquid/perps?coins=!!!',
      '/api/hyperliquid/candles?coin=BTC&interval=99h',
      '/api/hyperliquid/candles?coin=BTC&interval=1h&limit=999',
      '/api/hyperliquid/account?address=not-an-address',
      '/api/hyperliquid/stream?coins=!!!',
      '/api/analytics/imbalance?exchange=unknownex&symbol=BTC',
      '/api/analytics/imbalance?exchange=hyperliquid&symbol=BTC&depth=5&levels=10',
      '/api/hyperliquid/funding-extremes?minVolumeUsd=-5',
      '/api/hyperliquid/funding-extremes?topN=99',
    ];
    for (const badPath of badCases) {
      await expectBadRequest(base, badPath);
    }
    pass('HTTP 400 validation', `${badCases.length}/${badCases.length} invalid query requests rejected with 400`);

    const ticks = await readSse(base, '/api/hyperliquid/stream?coins=BTC,ETH', 1);
    assert(ticks.length >= 1, 'no SSE ticks');
    pass('GET /api/hyperliquid/stream', `${ticks.length} live tick(s), last ${ticks.at(-1).map((u) => `${u.coin} ${u.mid}`).join(', ')}; stream closed`);
  } finally {
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);
    await exited;
    clearTimeout(timer);
  }
  console.log(`\nSmoke test passed: ${checks.length}/14 checks`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error('Smoke test failed:', err.message);
    process.exit(1);
  },
);
