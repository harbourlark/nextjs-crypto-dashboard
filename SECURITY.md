# Security Policy

## Scope

`nextjs-crypto-dashboard` queries public market-data endpoints across Hyperliquid and 10 crypto exchanges using the official Siebly TypeScript SDKs. It does not store credentials, sign private requests, or submit orders.

## If You Add Authenticated Route Handlers

When extending this Next.js app with private endpoints from any Siebly SDK:

- Keep exchange API keys strictly server-side in environment variables read only inside Node.js Route Handlers. Never expose keys via `NEXT_PUBLIC_` variables.
- Restrict every exchange API key with a strict IP whitelist.
- Grant only the minimum permissions required for your workflow (read-only where possible, and never enable withdrawals on API keys).
- For Hyperliquid trading, use a dedicated API (agent) wallet rather than your main wallet's private key.

## Reporting a Vulnerability

Please report security issues privately through GitHub Security Advisories on this repository, or open a minimal issue without sensitive details requesting a private contact channel.
