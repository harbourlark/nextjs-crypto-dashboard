import type { NextRequest } from 'next/server';
import { fetchHyperliquidAccount } from '@/lib/hyperliquid';
import { errorJson, json } from '@/lib/http';
import { validateEvmAddress } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const address = validateEvmAddress(request.nextUrl.searchParams.get('address'));
    return json(await fetchHyperliquidAccount(address));
  } catch (err) {
    return errorJson(err);
  }
}
