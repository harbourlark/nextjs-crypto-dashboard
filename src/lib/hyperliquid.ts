import {
  RestClient,
  WebsocketClient,
  type CandleInterval,
  type DefaultLogger,
  type WebsocketMessageEvent,
} from '@siebly/hyperliquid-api';
import { normalizeBase } from './exchanges';
import type { Candle, HyperliquidAccount, HyperliquidPerp, MidPriceUpdate } from './types';

const client = new RestClient();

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
  if (!csv) return [...DEFAULT_COINS];
  const coins = csv
    .split(',')
    .map((c) => normalizeBase(c))
    .filter((c) => c.length > 0);
  return coins.length > 0 ? [...new Set(coins)] : [...DEFAULT_COINS];
}

export async function fetchHyperliquidPerps(
  coins: readonly string[] = DEFAULT_COINS,
): Promise<HyperliquidPerp[]> {
  const wanted = coins.map((c) => normalizeBase(c));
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

export async function fetchHyperliquidCandles(
  rawCoin: string,
  interval: CandleInterval = '1h',
  rawLimit = 24,
): Promise<Candle[]> {
  const coin = normalizeBase(rawCoin);
  const limit = Math.max(1, Math.min(rawLimit, 500));
  const endTime = Date.now();
  const startTime = endTime - INTERVAL_MS[interval] * (limit + 2);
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

export function isEvmAddress(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(value);
}

export async function fetchHyperliquidAccount(address: string): Promise<HyperliquidAccount> {
  const cleaned = address.trim();
  if (!isEvmAddress(cleaned)) {
    throw new Error('Address must be a 42-character 0x EVM address');
  }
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
 * Returns a teardown function that closes every socket the client opened.
 */
export function streamHyperliquidMids(
  coins: readonly string[],
  handlers: MidsStreamHandlers,
): () => void {
  const ws = new WebsocketClient({ connectionTimeout: 10_000 }, quietLogger);
  let closed = false;

  ws.on('message', (event: WebsocketMessageEvent) => {
    if (closed || event.channel !== 'allMids') return;
    const updatedAt = new Date().toISOString();
    const updates: MidPriceUpdate[] = [];
    for (const coin of coins) {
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
