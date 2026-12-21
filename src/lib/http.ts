import { NextResponse } from 'next/server';
import { ValidationError } from './validation';

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

export function errorJson(err: unknown, status = 502): NextResponse {
  const resolvedStatus = err instanceof ValidationError ? 400 : status;
  const message = err instanceof Error ? err.message : String(err);
  return json({ error: message }, resolvedStatus);
}
