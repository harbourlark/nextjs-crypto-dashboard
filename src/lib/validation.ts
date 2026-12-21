import type { CandleInterval } from '@siebly/hyperliquid-api';
import { ALL_EXCHANGES, VALID_CANDLE_INTERVALS, type ExchangeId } from './types';

const EXCHANGE_SET = new Set<string>(ALL_EXCHANGES);
const SYMBOL_RE = /^[A-Z0-9]{2,12}$/;
const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export function normalizeBase(symbol: string): string {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');
}

export function isExchangeId(value: string): value is ExchangeId {
  return EXCHANGE_SET.has(value);
}

export function isCandleInterval(value: string): value is CandleInterval {
  return (VALID_CANDLE_INTERVALS as readonly string[]).includes(value);
}

export function isEvmAddress(value: string): boolean {
  return EVM_ADDRESS_RE.test(value);
}

export function validateSymbol(raw: string, fieldName = 'symbol'): string {
  const normalized = normalizeBase(raw);
  if (!SYMBOL_RE.test(normalized)) {
    throw new ValidationError(
      `Invalid ${fieldName} "${raw}". Expected 2 to 12 alphanumeric characters (for example BTC, ETH, SOL).`,
    );
  }
  return normalized;
}

export function validateExchangeId(raw: string): ExchangeId {
  const id = raw.trim().toLowerCase();
  if (!isExchangeId(id)) {
    throw new ValidationError(
      `Unknown exchange "${raw}". Supported exchanges: ${ALL_EXCHANGES.join(', ')}.`,
    );
  }
  return id;
}

export function dedupeExchanges(exchanges: readonly ExchangeId[]): ExchangeId[] {
  const seen = new Set<ExchangeId>();
  const out: ExchangeId[] = [];
  for (const ex of exchanges) {
    if (!seen.has(ex)) {
      seen.add(ex);
      out.push(ex);
    }
  }
  return out;
}

export function parseStrictExchanges(csv?: string | null): ExchangeId[] {
  if (!csv || csv.trim() === '') return [...ALL_EXCHANGES];
  const parts = csv
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return [...ALL_EXCHANGES];
  const validated = parts.map((p) => validateExchangeId(p));
  return dedupeExchanges(validated);
}

export function parseStrictCoins(
  csv: string | null | undefined,
  defaults: readonly string[],
): string[] {
  if (!csv || csv.trim() === '') return [...defaults];
  const parts = csv
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return [...defaults];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const coin = validateSymbol(part, 'coin');
    if (!seen.has(coin)) {
      seen.add(coin);
      out.push(coin);
    }
  }
  return out;
}

export function validateIntegerRange(
  raw: string | number | null | undefined,
  fieldName: string,
  min: number,
  max: number,
  fallback: number,
): number {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new ValidationError(
      `Invalid ${fieldName} "${raw}". Expected an integer between ${min} and ${max}.`,
    );
  }
  return num;
}

export function validateCandleInterval(raw: string | null | undefined): CandleInterval {
  const interval = (raw ?? '1h').trim();
  if (!isCandleInterval(interval)) {
    throw new ValidationError(
      `Invalid interval "${interval}". Supported intervals: ${VALID_CANDLE_INTERVALS.join(', ')}.`,
    );
  }
  return interval;
}

export function validateEvmAddress(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim();
  if (!isEvmAddress(cleaned)) {
    throw new ValidationError('Pass ?address=0x... (a 42-character 0x EVM address).');
  }
  return cleaned;
}

export function validateNumberRange(
  raw: string | number | null | undefined,
  fieldName: string,
  min: number,
  max: number,
  fallback: number,
): number {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ValidationError(
      `Invalid ${fieldName} "${raw}". Expected a finite number between ${min} and ${max}.`,
    );
  }
  return num;
}
