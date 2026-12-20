import { EXCHANGE_INFOS } from '@/lib/exchanges';
import { json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return json({
    status: 'ok',
    exchanges: EXCHANGE_INFOS.length,
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
}
