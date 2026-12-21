# Changelog

## 0.2.0 - 2026-12-21

- Added pure typed market-data analytics module (`src/lib/analytics.ts`): `computeOrderBookImbalance`, `summariseCrossExchangeSpread`, and `rankHyperliquidFundingExtremes`.
- Added `GET /api/analytics/imbalance` (top-N L2 order book notional depth, imbalance ratio, dominant side, and size-weighted mid price across all 10 exchanges).
- Added `GET /api/hyperliquid/funding-extremes` (scans all Hyperliquid perpetual markets with configurable `minVolumeUsd` and `topN` filters) backed by `fetchAllHyperliquidPerps()`.
- Enriched `GET /api/prices` with a non-breaking `analytics` summary (`medianMidPrice`, `midRangeBps`, `crossedSpreadBps`, and per-venue deviations from median in bps).
- Added strict `validateNumberRange` helper, zero-network `node:test` unit suite (`npm test`) wired into GitHub Actions CI, and expanded `scripts/smoke.mjs` to 14 live mainnet checks (including 13 HTTP 400 validation cases).

## 0.1.1 - 2026-12-21

- Added lazy per-exchange Siebly SDK public REST client cache (`src/lib/clients.ts`) shared across `src/lib/exchanges.ts` and `src/lib/hyperliquid.ts`, exposing `cachedClients` in `GET /api/health`.
- Added strict query-parameter validation and exchange/coin deduplication (`src/lib/validation.ts`) with automatic HTTP 400 JSON responses via `src/lib/http.ts`.
- Expanded `scripts/smoke.mjs` to 12 live mainnet checks covering 10/10 exchanges, subset deduplication, warm client cache reuse, 9 HTTP 400 validation cases, and live Hyperliquid SSE streaming with teardown.
- Expanded `README.md` with architecture diagram, full endpoint/parameter table, troubleshooting, and all 10 active Siebly SDKs; added `SECURITY.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`.

## 0.1.0 - 2026-12-20

- Initial release of the Next.js 15 App Router dashboard and 10-exchange Siebly TypeScript SDK Route Handlers.
