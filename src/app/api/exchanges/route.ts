import { EXCHANGE_INFOS } from '@/lib/exchanges';
import { json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return json({ count: EXCHANGE_INFOS.length, exchanges: EXCHANGE_INFOS });
}
