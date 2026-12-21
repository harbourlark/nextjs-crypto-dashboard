# Changelog

## 0.1.1 - 2026-12-21

- Added lazy per-exchange Siebly SDK public REST client cache (`src/lib/clients.ts`) shared across `src/lib/exchanges.ts` and `src/lib/hyperliquid.ts`, exposing `cachedClients` in `GET /api/health`.
- Added strict query-parameter validation and exchange/coin deduplication (`src/lib/validation.ts`) with automatic HTTP 400 JSON responses via `src/lib/http.ts`.
- Expanded `scripts/smoke.mjs` to 12 live mainnet checks covering 10/10 exchanges, subset deduplication, warm client cache reuse, 9 HTTP 400 validation cases, and live Hyperliquid SSE streaming with teardown.
- Expanded `README.md` with architecture diagram, full endpoint/parameter table, troubleshooting, and all 10 active Siebly SDKs; added `SECURITY.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`.

## 0.1.0 - 2026-12-20

- Initial release of the Next.js 15 App Router dashboard and 10-exchange Siebly TypeScript SDK Route Handlers.
