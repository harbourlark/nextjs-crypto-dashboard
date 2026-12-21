import type { NextRequest } from 'next/server';
import { parseCoins, streamHyperliquidMids } from '@/lib/hyperliquid';
import { errorJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  let coins: string[];
  try {
    coins = parseCoins(request.nextUrl.searchParams.get('coins'));
  } catch (err) {
    return errorJson(err);
  }

  const encoder = new TextEncoder();
  let teardown: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stop = (): void => {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    teardown?.();
    teardown = null;
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown): void => {
        if (!teardown) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          stop();
        }
      };

      teardown = streamHyperliquidMids(coins, {
        onMids: (updates) => send('mids', updates),
        onError: (message) => send('error', { message }),
      });
      send('ready', { coins });
      heartbeat = setInterval(() => send('ping', { t: Date.now() }), 15_000);

      request.signal.addEventListener('abort', () => {
        stop();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
