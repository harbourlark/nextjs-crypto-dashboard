# nextjs-crypto-dashboard

[![Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Siebly SDKs](https://img.shields.io/badge/Siebly_SDKs-10_exchanges-0ea5e9)](https://docs.siebly.com/)

A Next.js 15 App Router dashboard and server-side market data API for Hyperliquid perpetuals and 10 crypto exchanges. Every exchange call runs inside Node.js Route Handlers using the open-source [Siebly](https://siebly.io) TypeScript SDKs ([siebly.com](https://siebly.com)), so the browser only ever talks to your own `/api` routes and exchange SDK clients stay strictly on the server.

## Architecture

```text
Browser (React 19 MarketDashboard)
   |
   |  GET /api/prices, /api/orderbook, /api/hyperliquid/*
   |  EventSource /api/hyperliquid/stream (SSE)
   v
Next.js 15 App Router Route Handlers (runtime = 'nodejs', force-dynamic)
   |
   |  src/lib/validation.ts  (strict HTTP 400 query validation + deduplication)
   |  src/lib/clients.ts     (lazy cached per-exchange Siebly REST clients)
   |  src/lib/hyperliquid.ts (perps, candles, account lookup, allMids WebSocket)
   |  src/lib/exchanges.ts   (normalised 10-exchange order books + price spreads)
   |  src/lib/analytics.ts   (order book imbalance, spread summary, funding extremes)
   v
10 Siebly TypeScript SDKs (serverExternalPackages in next.config.ts)
Hyperliquid | Binance | Bybit | OKX | Bitget | KuCoin | Gate.io | Coinbase | Kraken | HTX
```

## Features

- Live Hyperliquid mid prices over Server-Sent Events (`GET /api/hyperliquid/stream`), backed by `@siebly/hyperliquid-api` `WebsocketClient` with idempotent teardown on disconnect.
- Cross-exchange price comparison across all 10 exchanges (`GET /api/prices`), with `min`, `max`, `spreadBps`, exchange deduplication, and per-exchange latency.
- Hyperliquid perpetuals snapshot (`GET /api/hyperliquid/perps`): mark, mid, oracle, hourly funding, annualised funding APR, open interest in USD, and 24h notional volume.
- Normalised L2 order book (`GET /api/orderbook`) for any of the 10 exchanges with spread in bps and top-of-book depth in USD.
- Hyperliquid OHLCV candles (`GET /api/hyperliquid/candles`) and read-only clearinghouse account lookup (`GET /api/hyperliquid/account`).
- Lazy per-exchange Siebly SDK REST client cache (`src/lib/clients.ts`) so Route Handlers reuse connections across requests instead of recreating clients on every hit.
- Strict input validation (`src/lib/validation.ts`) returning JSON HTTP 400 errors for invalid symbols, unknown exchanges, out-of-range depth/limit values, invalid candle intervals, or malformed EVM addresses.
- Zero API keys required out of the box; strict TypeScript, React 19, no UI framework overhead.

## Why run exchange SDKs in Route Handlers

Exchange clients belong on the server. Running them in App Router Route Handlers (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`) means API keys never reach the client bundle, WebSocket connections are managed cleanly on the server, and exchange-specific responses are normalised to one schema before they leave your app. All 10 SDKs are listed in `serverExternalPackages` in `next.config.ts`, so Next.js loads them as native Node.js modules rather than bundling them.

## Quickstart

Requires Node.js 20 or later.

```bash
git clone https://github.com/harbourlark/nextjs-crypto-dashboard.git
cd nextjs-crypto-dashboard
npm install
npm run dev
```

Open `http://localhost:3000`.

## API endpoints

| Route | Query parameters | Description |
| --- | --- | --- |
| `GET /api/health` | None | Service status, exchange count, cached Siebly client count, and uptime |
| `GET /api/exchanges` | None | Metadata for all 10 exchanges, SDK package names, and market formats |
| `GET /api/prices` | `symbol` (default `BTC`), `exchanges` (optional CSV) | Best bid/ask across all 10 exchanges (or a deduplicated subset), plus `min`, `max`, `spreadBps`, and `errors` |
| `GET /api/orderbook` | `exchange` (default `hyperliquid`), `symbol` (default `BTC`), `depth` (1 to 50, default `10`) | Normalised L2 order book with spread and top-of-book USD depth |
| `GET /api/hyperliquid/perps` | `coins` (CSV, default `BTC,ETH,SOL,HYPE`) | Mark, mid, oracle, hourly funding, APR %, open interest USD, and 24h volume |
| `GET /api/hyperliquid/candles` | `coin` (default `BTC`), `interval` (default `1h`), `limit` (1 to 500, default `24`) | Hyperliquid OHLCV candles |
| `GET /api/hyperliquid/account` | `address` (required 42-char `0x...` EVM address) | Read-only Hyperliquid clearinghouse summary and open positions |
| `GET /api/hyperliquid/funding-extremes` | `minVolumeUsd` (default `1000000`), `topN` (1 to 25, default `5`) | Scans all Hyperliquid perps and ranks highest positive and most negative annualised funding rates |
| `GET /api/analytics/imbalance` | `exchange` (default `hyperliquid`), `symbol` (default `BTC`), `depth` (1 to 50), `levels` (1 to `depth`) | Top-N L2 order book bid/ask depth in USD, imbalance ratio, dominant side, and weighted mid price |
| `GET /api/hyperliquid/stream` | `coins` (CSV, default `BTC,ETH,SOL,HYPE`) | SSE stream of live Hyperliquid `allMids` ticks; closes the upstream socket on client disconnect |

Invalid parameters return HTTP 400 with `{ "error": "..." }`.

## Scripts

```bash
npm run typecheck   # tsc --noEmit
npm test            # zero-network node:test unit suite for analytics and validation
npm run build       # next build
npm run smoke       # live mainnet smoke test (14 checks, zero API keys)
```

The smoke test builds if needed, starts `next start` on a free local port, checks every route against live mainnet data (10/10 exchanges on `/api/prices`, subset deduplication, warm 10/10 client cache, Hyperliquid HLP vault account, 13 HTTP 400 validation checks, and a live SSE tick with clean disconnect), then shuts the server down.

## Project layout

```text
src/lib/clients.ts                  Lazy cached Siebly SDK public REST clients (10 exchanges)
src/lib/validation.ts               Strict query validation, ValidationError, and deduplication
src/lib/http.ts                     no-store JSON responses and HTTP 400 error mapping
src/lib/exchanges.ts                10-exchange price comparison, order books, exchange metadata
src/lib/hyperliquid.ts              Perps snapshot, candles, account lookup, allMids WebSocket helper
src/lib/analytics.ts                Pure order book imbalance, cross-exchange spread, and funding analytics
src/lib/types.ts                    Shared TypeScript interfaces
src/app/api/**/route.ts             Next.js App Router Route Handlers
src/components/MarketDashboard.tsx  React 19 client dashboard
tests/analytics.test.mjs            Zero-network node:test unit suite
scripts/smoke.mjs                   End-to-end live mainnet smoke test
```

## Siebly SDKs used (all 10 active exchanges)

| Exchange | npm package | GitHub repository | Docs |
| --- | --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) |
| Binance | `binance` | [tiagosiebler/binance](https://github.com/tiagosiebler/binance) | [docs.siebly.com/binance/](https://docs.siebly.com/binance/) |
| Bybit | `bybit-api` | [tiagosiebler/bybit-api](https://github.com/tiagosiebler/bybit-api) | [docs.siebly.com/bybit/](https://docs.siebly.com/bybit/) |
| OKX | `okx-api` | [tiagosiebler/okx-api](https://github.com/tiagosiebler/okx-api) | [docs.siebly.com/okx/](https://docs.siebly.com/okx/) |
| Bitget | `bitget-api` | [tiagosiebler/bitget-api](https://github.com/tiagosiebler/bitget-api) | [docs.siebly.com/bitget/](https://docs.siebly.com/bitget/) |
| KuCoin | `kucoin-api` | [tiagosiebler/kucoin-api](https://github.com/tiagosiebler/kucoin-api) | [docs.siebly.com/kucoin/](https://docs.siebly.com/kucoin/) |
| Gate.io | `gateio-api` | [tiagosiebler/gateio-api](https://github.com/tiagosiebler/gateio-api) | [docs.siebly.com/gateio/](https://docs.siebly.com/gateio/) |
| Coinbase | `coinbase-api` | [tiagosiebler/coinbase-api](https://github.com/tiagosiebler/coinbase-api) | [docs.siebly.com/coinbase/](https://docs.siebly.com/coinbase/) |
| Kraken | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) | [docs.siebly.com/kraken/](https://docs.siebly.com/kraken/) |
| HTX | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) | [docs.siebly.com/htx/](https://docs.siebly.com/htx/) |

Documentation: [docs.siebly.com](https://docs.siebly.com/) and the Hyperliquid guide at [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/). More about the TypeScript SDKs at [siebly.io](https://siebly.io) and [siebly.com](https://siebly.com).

## Related examples

- [harbourlark/hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp): Hyperliquid MCP server for AI coding agents
- [harbourlark/crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server): 10-exchange MCP server
- [harbourlark/hyperliquid-live-chart](https://github.com/harbourlark/hyperliquid-live-chart): TradingView Lightweight Charts live Hyperliquid chart
- [harbourlark/crypto-ai-sdk-tools](https://github.com/harbourlark/crypto-ai-sdk-tools): Vercel AI SDK tools across all 10 exchanges
- [harbourlark/tradingview-crypto-webhook](https://github.com/harbourlark/tradingview-crypto-webhook): TradingView webhook server for 10 exchanges

## Troubleshooting

- **One exchange times out in `/api/prices`**: `comparePrices` uses `Promise.allSettled` with a 10s per-exchange timeout, so one regional or upstream blip never breaks the other 9 exchanges. Inspect the `errors` array in the response.
- **SSE stream behind a reverse proxy**: `/api/hyperliquid/stream` sets `x-accel-buffering: no` and `cache-control: no-store, no-transform` and sends a `ping` heartbeat every 15 seconds. Make sure your reverse proxy does not buffer `text/event-stream` responses.
- **Next.js bundler warnings with exchange SDKs**: Keep all 10 packages in `serverExternalPackages` in `next.config.ts` and keep `export const runtime = 'nodejs'` on every Route Handler.

## Security

Everything in this repository uses public market data, so no API keys are required. If you extend it with authenticated Route Handlers:

- Keep exchange API keys strictly server-side in environment variables read only by Route Handlers. Never prefix them with `NEXT_PUBLIC_`.
- Use strict IP whitelists on every exchange API key.
- Grant only the minimum permissions required (read-only where possible, never enable withdrawals).
- For Hyperliquid trading, use a dedicated API (agent) wallet rather than your main wallet's private key.

See [SECURITY.md](./SECURITY.md) for the full policy.

## Licence

MIT
