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

    const home = await fetch(base + '/');
    const html = await home.text();
    assert(home.status === 200 && html.includes('Next.js Crypto Dashboard'), 'home page missing title');
    pass('GET /', `200 HTML, ${html.length} bytes, title present`);

    const health = await getJson(base, '/api/health');
    assert(health.status === 'ok' && health.exchanges === 10, 'health did not report 10 exchanges');
    pass('GET /api/health', `status ok, ${health.exchanges} exchanges`);

    const ex = await getJson(base, '/api/exchanges');
    assert(ex.count === 10, 'expected 10 exchanges');
    pass('GET /api/exchanges', ex.exchanges.map((e) => e.sdk).join(', '));

    const prices = await getJson(base, '/api/prices?symbol=BTC');
    assert(prices.tickers.length === 10 && prices.errors.length === 0, `prices: ${prices.tickers.length}/10 ok, errors ${JSON.stringify(prices.errors)}`);
    pass('GET /api/prices?symbol=BTC', `10/10 ok, 0 errors, min ${prices.min}, max ${prices.max}, spread ${prices.spreadBps} bps; ` +
      prices.tickers.map((t) => `${t.exchange} ${t.midPrice}`).join(', '));

    const book = await getJson(base, '/api/orderbook?exchange=hyperliquid&symbol=ETH&depth=5');
    assert(book.bids.length > 0 && book.asks.length > 0 && book.bids[0].price < book.asks[0].price && typeof book.spreadBps === 'number', 'bad order book');
    pass('GET /api/orderbook', `ETH bid ${book.bids[0].price} / ask ${book.asks[0].price}, ${book.spreadBps} bps, ${book.bids.length}x${book.asks.length} levels`);

    const perps = await getJson(base, '/api/hyperliquid/perps?coins=BTC,ETH,SOL,HYPE');
    const coins = perps.perps.map((p) => p.coin);
    assert(['BTC', 'ETH', 'SOL', 'HYPE'].every((c) => coins.includes(c)), 'missing perps');
    assert(perps.perps.every((p) => p.markPrice > 0 && Number.isFinite(p.fundingRateHourly) && p.openInterestUsd > 0), 'bad perp metrics');
    pass('GET /api/hyperliquid/perps', perps.perps.map((p) => `${p.coin} mark ${p.markPrice} f1h ${p.fundingRateHourly} APR ${p.fundingAprPercent}% OI $${Math.round(p.openInterestUsd / 1e6)}M`).join('; '));

    const candles = await getJson(base, '/api/hyperliquid/candles?coin=BTC&interval=1h&limit=12');
    assert(candles.candles.length === 12, `expected 12 candles, got ${candles.candles.length}`);
    pass('GET /api/hyperliquid/candles', `12 bars, last close ${candles.candles[11].close}`);

    const account = await getJson(base, `/api/hyperliquid/account?address=${HLP_VAULT}`);
    assert(account.accountValue > 0, 'HLP account value missing');
    pass('GET /api/hyperliquid/account', `HLP vault account value $${Math.round(account.accountValue).toLocaleString('en-GB')}, ${account.positions.length} positions`);

    const ticks = await readSse(base, '/api/hyperliquid/stream?coins=BTC,ETH', 1);
    assert(ticks.length >= 1, 'no SSE ticks');
    pass('GET /api/hyperliquid/stream', `${ticks.length} live tick(s), last ${ticks.at(-1).map((u) => `${u.coin} ${u.mid}`).join(', ')}; stream closed`);
  } finally {
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);
    await exited;
    clearTimeout(timer);
  }
  console.log(`\nSmoke test passed: ${checks.length}/9 checks`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error('Smoke test failed:', err.message);
    process.exit(1);
  },
);
