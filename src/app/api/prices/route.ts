import type { NextRequest } from 'next/server';
import { summariseCrossExchangeSpread } from '@/lib/analytics';
import { comparePrices, parseExchangeList } from '@/lib/exchanges';
import { errorJson, json } from '@/lib/http';
import { validateSymbol } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const symbol = validateSymbol(params.get('symbol') ?? 'BTC', 'symbol');
    const exchanges = parseExchangeList(params.get('exchanges'));
    const result = await comparePrices(symbol, exchanges);
    const mids = result.tickers.map((t) => t.midPrice);
    const min = mids.length > 0 ? Math.min(...mids) : null;
    const max = mids.length > 0 ? Math.max(...mids) : null;
    const spreadBps =
      min !== null && max !== null && min > 0 ? Math.round(((max - min) / min) * 1e6) / 100 : null;
    const analytics = summariseCrossExchangeSpread(result);
    return json({ ...result, ok: result.tickers.length, min, max, spreadBps, analytics });
  } catch (err) {
    return errorJson(err);
  }
}
