import type { NextRequest } from 'next/server';
import { fetchOrderBook } from '@/lib/exchanges';
import { errorJson, json } from '@/lib/http';
import { validateExchangeId, validateIntegerRange, validateSymbol } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const exchange = validateExchangeId(params.get('exchange') ?? 'hyperliquid');
    const symbol = validateSymbol(params.get('symbol') ?? 'BTC', 'symbol');
    const depth = validateIntegerRange(params.get('depth'), 'depth', 1, 50, 10);
    return json(await fetchOrderBook(exchange, symbol, depth));
  } catch (err) {
    return errorJson(err);
  }
}
