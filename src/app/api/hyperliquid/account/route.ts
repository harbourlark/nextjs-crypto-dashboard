import type { NextRequest } from 'next/server';
import { fetchHyperliquidAccount, isEvmAddress } from '@/lib/hyperliquid';
import { errorJson, json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const address = (request.nextUrl.searchParams.get('address') ?? '').trim();
  if (!isEvmAddress(address)) return json({ error: 'Pass ?address=0x... (42 characters)' }, 400);
  try {
    return json(await fetchHyperliquidAccount(address));
  } catch (err) {
    return errorJson(err);
  }
}
