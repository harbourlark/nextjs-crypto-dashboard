import type { NextRequest } from 'next/server';
import { fetchHyperliquidPerps, parseCoins } from '@/lib/hyperliquid';
import { errorJson, json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const coins = parseCoins(request.nextUrl.searchParams.get('coins'));
    const perps = await fetchHyperliquidPerps(coins);
    return json({ count: perps.length, perps });
  } catch (err) {
    return errorJson(err);
  }
}
