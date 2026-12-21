import {
  WebsocketClient,
  type CandleInterval,
  type DefaultLogger,
  type WebsocketMessageEvent,
} from '@siebly/hyperliquid-api';
import { getHyperliquidClient } from './clients';
import type { Candle, HyperliquidAccount, HyperliquidPerp, MidPriceUpdate } from './types';
import {
  isEvmAddress,
  parseStrictCoins,
  validateEvmAddress,
  validateIntegerRange,
  validateSymbol,
} from './validation';

export { isEvmAddress };

export const DEFAULT_COINS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;

const INTERVAL_MS: Record<CandleInterval, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '8h': 28_800_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '3d': 259_200_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
};

const quietLogger: DefaultLogger = {
  trace: () => undefined,
  info: () => undefined,
  error: () => undefined,
};

function round(value: number, dp = 2): number {
  const factor = 10 ** dp;
  return Math.round(value * factor) / factor;
}

export function parseCoins(csv: string | null): string[] {
  return parseStrictCoins(csv, DEFAULT_COINS);
}

export async function fetchHyperliquidPerps(
  coins: readonly string[] = DEFAULT_COINS,
): Promise<HyperliquidPerp[]> {
  const wanted = [...new Set(coins.map((c) => validateSymbol(c, 'coin')))];
  const client = getHyperliquidClient();
  const [meta, contexts] = await client.getPerpAssetContexts();
  const rows: HyperliquidPerp[] = [];

  meta.universe.forEach((asset, index) => {
    const ctx = contexts[index];
    if (!ctx || !wanted.includes(asset.name)) return;
    const markPrice = Number(ctx.markPx);
    const fundingRateHourly = Number(ctx.funding);
    rows.push({
      coin: asset.name,
      markPrice,
      midPrice: ctx.midPx ? Number(ctx.midPx) : null,
      oraclePrice: Number(ctx.oraclePx),
      fundingRateHourly,
      fundingAprPercent: round(fundingRateHourly * 24 * 365 * 100, 4),
      openInterestUsd: round(Number(ctx.openInterest) * markPrice, 2),
      dayVolumeUsd: round(Number(ctx.dayNtlVlm), 2),
    });
  });

  rows.sort((a, b) => wanted.indexOf(a.coin) - wanted.indexOf(b.coin));
  return rows;
}

export async function fetchAllHyperliquidPerps(): Promise<HyperliquidPerp[]> {
  const client = getHyperliquidClient();
  const [meta, contexts] = await client.getPerpAssetContexts();
  const rows: HyperliquidPerp[] = [];

  meta.universe.forEach((asset, index) => {
    const ctx = contexts[index];
    if (!ctx) return;
    const markPrice = Number(ctx.markPx);
    const fundingRateHourly = Number(ctx.funding);
    rows.push({
      coin: asset.name,
      markPrice,
      midPrice: ctx.midPx ? Number(ctx.midPx) : null,
      oraclePrice: Number(ctx.oraclePx),
      fundingRateHourly,
      fundingAprPercent: round(fundingRateHourly * 24 * 365 * 100, 4),
      openInterestUsd: round(Number(ctx.openInterest) * markPrice, 2),
      dayVolumeUsd: round(Number(ctx.dayNtlVlm), 2),
    });
  });

  rows.sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);
  return rows;
}

export async function fetchHyperliquidCandles(
  rawCoin: string,
  interval: CandleInterval = '1h',
  rawLimit = 24,
): Promise<Candle[]> {
  const coin = validateSymbol(rawCoin, 'coin');
  const limit = validateIntegerRange(rawLimit, 'limit', 1, 500, 24);
  const endTime = Date.now();
  const startTime = endTime - INTERVAL_MS[interval] * (limit + 2);
  const client = getHyperliquidClient();
  const rows = await client.getCandles({ coin, interval, startTime, endTime });

  return rows.slice(-limit).map((bar) => ({
    openTime: bar.t,
    closeTime: bar.T,
    open: Number(bar.o),
    high: Number(bar.h),
    low: Number(bar.l),
    close: Number(bar.c),
    volume: Number(bar.v),
    trades: bar.n,
  }));
}

export async function fetchHyperliquidAccount(address: string): Promise<HyperliquidAccount> {
  const cleaned = validateEvmAddress(address);
  const client = getHyperliquidClient();
  const summary = await client.getPerpAccountSummary({ user: cleaned });
  return {
    address: cleaned,
    accountValue: Number(summary.marginSummary.accountValue),
    totalNotional: Number(summary.marginSummary.totalNtlPos),
    withdrawable: Number(summary.withdrawable),
    positions: summary.assetPositions.map(({ position }) => ({
      coin: position.coin,
      size: Number(position.szi),
      entryPrice: position.entryPx ? Number(position.entryPx) : null,
      positionValue: Number(position.positionValue),
      unrealizedPnl: Number(position.unrealizedPnl),
    })),
  };
}

export interface MidsStreamHandlers {
  onMids: (updates: MidPriceUpdate[]) => void;
  onError: (message: string) => void;
}

/**
 * Subscribes to the Hyperliquid allMids channel and forwards the requested coins.
 * Returns an idempotent teardown function that closes every socket the client opened.
 */
export function streamHyperliquidMids(
  coins: readonly string[],
  handlers: MidsStreamHandlers,
): () => void {
  const wanted = [...new Set(coins.map((c) => validateSymbol(c, 'coin')))];
  const ws = new WebsocketClient({ connectionTimeout: 10_000 }, quietLogger);
  let closed = false;

  ws.on('message', (event: WebsocketMessageEvent) => {
    if (closed || event.channel !== 'allMids') return;
    const updatedAt = new Date().toISOString();
    const updates: MidPriceUpdate[] = [];
    for (const coin of wanted) {
      const mid = Number(event.data.mids[coin]);
      if (Number.isFinite(mid) && mid > 0) updates.push({ coin, mid, updatedAt });
    }
    if (updates.length > 0) handlers.onMids(updates);
  });

  ws.on('exception', (err: unknown) => {
    if (!closed) handlers.onError(err instanceof Error ? err.message : String(err));
  });

  void ws.subscribe({ type: 'allMids' }).catch((err: unknown) => {
    if (!closed) handlers.onError(err instanceof Error ? err.message : String(err));
  });

  return () => {
    if (closed) return;
    closed = true;
    ws.removeAllListeners();
    ws.closeAll();
  };
}
