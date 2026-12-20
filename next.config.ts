import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Exchange SDKs stay as plain Node.js requires on the server instead of being bundled.
  serverExternalPackages: [
    '@siebly/hyperliquid-api',
    'binance',
    'bybit-api',
    'okx-api',
    'bitget-api',
    'kucoin-api',
    'gateio-api',
    'coinbase-api',
    '@siebly/kraken-api',
    '@siebly/htx-api',
  ],
};

export default nextConfig;
