import type { NextRequest } from 'next/server';
import { rankHyperliquidFundingExtremes } from '@/lib/analytics';
import { fetchAllHyperliquidPerps } from '@/lib/hyperliquid';
import { errorJson, json } from '@/lib/http';
import { validateIntegerRange, validateNumberRange } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const minVolumeUsd = validateNumberRange(
      params.get('minVolumeUsd'),
      'minVolumeUsd',
      0,
      1_000_000_000_000,
      1_000_000,
    );
    const topN = validateIntegerRange(params.get('topN'), 'topN', 1, 25, 5);
    const perps = await fetchAllHyperliquidPerps();
    return json(rankHyperliquidFundingExtremes(perps, { minVolumeUsd, topN }));
  } catch (err) {
    return errorJson(err);
  }
}
