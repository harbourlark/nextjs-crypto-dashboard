import type { NextRequest } from 'next/server';
import { fetchHyperliquidCandles } from '@/lib/hyperliquid';
import { errorJson, json } from '@/lib/http';
import { validateCandleInterval, validateIntegerRange, validateSymbol } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const coin = validateSymbol(params.get('coin') ?? 'BTC', 'coin');
    const interval = validateCandleInterval(params.get('interval'));
    const limit = validateIntegerRange(params.get('limit'), 'limit', 1, 500, 24);
    const candles = await fetchHyperliquidCandles(coin, interval, limit);
    return json({ coin, interval, count: candles.length, candles });
  } catch (err) {
    return errorJson(err);
  }
}
