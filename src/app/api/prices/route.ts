import type { NextRequest } from 'next/server';
import { comparePrices, normalizeBase, parseExchangeList } from '@/lib/exchanges';
import { errorJson, json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const symbol = normalizeBase(params.get('symbol') ?? 'BTC');
  if (!/^[A-Z0-9]{2,12}$/.test(symbol)) return json({ error: 'Invalid symbol' }, 400);
  try {
    const result = await comparePrices(symbol, parseExchangeList(params.get('exchanges') ?? undefined));
    const mids = result.tickers.map((t) => t.midPrice);
    const min = mids.length > 0 ? Math.min(...mids) : null;
    const max = mids.length > 0 ? Math.max(...mids) : null;
    const spreadBps =
      min !== null && max !== null && min > 0 ? Math.round(((max - min) / min) * 1e6) / 100 : null;
    return json({ ...result, ok: result.tickers.length, min, max, spreadBps });
  } catch (err) {
    return errorJson(err);
  }
}
