import type { NextRequest } from 'next/server';
import { fetchOrderBook, isExchangeId, normalizeBase } from '@/lib/exchanges';
import { errorJson, json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const exchange = (params.get('exchange') ?? 'hyperliquid').toLowerCase();
  if (!isExchangeId(exchange)) return json({ error: 'Unknown exchange' }, 400);
  const symbol = normalizeBase(params.get('symbol') ?? 'BTC');
  const depth = Math.max(1, Math.min(Number(params.get('depth') ?? 10) || 10, 50));
  try {
    return json(await fetchOrderBook(exchange, symbol, depth));
  } catch (err) {
    return errorJson(err);
  }
}
