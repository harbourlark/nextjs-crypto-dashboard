import type { NextRequest } from 'next/server';
import { isCandleInterval } from '@/lib/exchanges';
import { fetchHyperliquidCandles } from '@/lib/hyperliquid';
import { errorJson, json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const coin = params.get('coin') ?? 'BTC';
  const interval = params.get('interval') ?? '1h';
  if (!isCandleInterval(interval)) return json({ error: 'Invalid interval' }, 400);
  const limit = Number(params.get('limit') ?? 24) || 24;
  try {
    const candles = await fetchHyperliquidCandles(coin, interval, limit);
    return json({ coin: coin.toUpperCase(), interval, count: candles.length, candles });
  } catch (err) {
    return errorJson(err);
  }
}
