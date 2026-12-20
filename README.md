# nextjs-crypto-dashboard

A Next.js 15 dashboard and server-side market data API for Hyperliquid perpetuals and 10 crypto exchanges. Every exchange call runs inside App Router Route Handlers using the open-source [Siebly](https://siebly.io) TypeScript SDKs, so the browser only ever talks to your own `/api` routes.

- Live Hyperliquid mid prices over Server-Sent Events, backed by the `@siebly/hyperliquid-api` WebsocketClient
- Cross-exchange price comparison across all 10 exchanges, with min, max and spread in bps
- Hyperliquid perps: mark, mid, hourly funding, funding APR, open interest and 24h volume
- Normalised L2 order book for any of the 10 exchanges
- Hyperliquid OHLCV candles and read-only clearinghouse account lookup
- Strict TypeScript, React 19, no UI framework, no API keys needed

## Why run exchange SDKs in Route Handlers

Exchange clients belong on the server. Running them in Route Handlers (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`) means API keys never reach the client bundle, WebSocket connections are opened once per stream on the server rather than in every browser tab, and responses are normalised to one shape before they leave your app. The SDKs are listed in `serverExternalPackages` in `next.config.ts`, so Next.js loads them as plain Node.js modules instead of bundling them.

## Quickstart

Requires Node.js 20 or later.

```bash
git clone https://github.com/harbourlark/nextjs-crypto-dashboard.git
cd nextjs-crypto-dashboard
npm install
npm run dev
```

Open http://localhost:3000.

## Endpoints

| Route | Description |
| --- | --- |
| `GET /api/health` | Status and exchange count |
| `GET /api/exchanges` | The 10 exchanges, SDK package and market format |
| `GET /api/prices?symbol=BTC` | Best bid/ask on all 10 exchanges, plus `min`, `max`, `spreadBps` and an `errors` array |
| `GET /api/orderbook?exchange=hyperliquid&symbol=ETH&depth=5` | Normalised L2 book with spread and top-of-book depth |
| `GET /api/hyperliquid/perps?coins=BTC,ETH,SOL,HYPE` | Mark, mid, funding (1h and APR %), OI in USD, 24h volume |
| `GET /api/hyperliquid/candles?coin=BTC&interval=1h&limit=12` | OHLCV candles |
| `GET /api/hyperliquid/account?address=0x...` | Read-only clearinghouse summary and positions |
| `GET /api/hyperliquid/stream?coins=BTC,ETH` | SSE stream of live mids; closes the upstream socket when the client disconnects |

## Scripts

```bash
npm run typecheck   # tsc --noEmit
npm run build       # next build
npm run smoke       # live mainnet smoke test
```

The smoke test builds if needed, starts `next start` on a free port, hits every route against live mainnet data (including 10/10 exchanges on `/api/prices`, the Hyperliquid HLP vault account and at least one SSE tick), then shuts the server down and exits.

## Project layout

```
src/lib/exchanges.ts     10-exchange price comparison, order books, exchange metadata
src/lib/hyperliquid.ts   perps snapshot, candles, account lookup, allMids WebSocket helper
src/app/api/**/route.ts  Route Handlers
src/components/MarketDashboard.tsx  client UI
scripts/smoke.mjs        live smoke test
```

## SDKs used

| Exchange | Package | Repo |
| --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

Docs: [docs.siebly.com](https://docs.siebly.com/), with the Hyperliquid guide at [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/). More about the SDKs at [siebly.com](https://siebly.com).

## Security

Everything here is public market data, so no keys are needed. If you add authenticated routes:

- Keep exchange API keys strictly server-side, in environment variables read only by Route Handlers. Never prefix them with `NEXT_PUBLIC_`.
- Use strict IP whitelists on every exchange API key.
- Grant only the minimum permissions the feature needs (read-only where possible, never withdrawals).
- For Hyperliquid trading, use a dedicated API (agent) wallet rather than your main wallet's private key.

## Licence

MIT
