import { getPublicClient } from './clients';
import {
  ALL_EXCHANGES,
  type BookLevel,
  type ComparePricesResult,
  type ExchangeError,
  type ExchangeId,
  type ExchangeInfo,
  type ExchangeTicker,
  type NormalizedOrderBook,
} from './types';
import {
  dedupeExchanges,
  isCandleInterval,
  isExchangeId,
  normalizeBase,
  parseStrictExchanges,
  validateIntegerRange,
  validateSymbol,
} from './validation';

export { isCandleInterval, isExchangeId, normalizeBase };

export const EXCHANGE_INFOS: readonly ExchangeInfo[] = [
  { id: 'hyperliquid', name: 'Hyperliquid', sdk: '@siebly/hyperliquid-api', marketFormat: 'BTC-PERP' },
  { id: 'binance', name: 'Binance', sdk: 'binance', marketFormat: 'BTCUSDT' },
  { id: 'bybit', name: 'Bybit', sdk: 'bybit-api', marketFormat: 'BTCUSDT' },
  { id: 'okx', name: 'OKX', sdk: 'okx-api', marketFormat: 'BTC-USDT' },
  { id: 'bitget', name: 'Bitget', sdk: 'bitget-api', marketFormat: 'BTCUSDT' },
  { id: 'kucoin', name: 'KuCoin', sdk: 'kucoin-api', marketFormat: 'BTC-USDT' },
  { id: 'gateio', name: 'Gate.io', sdk: 'gateio-api', marketFormat: 'BTC_USDT' },
  { id: 'coinbase', name: 'Coinbase', sdk: 'coinbase-api', marketFormat: 'BTC-USD' },
  { id: 'kraken', name: 'Kraken', sdk: '@siebly/kraken-api', marketFormat: 'XBTUSD' },
  { id: 'htx', name: 'HTX', sdk: '@siebly/htx-api', marketFormat: 'btcusdt' },
];

function round(value: number, dp = 2): number {
  const factor = 10 ** dp;
  return Math.round(value * factor) / factor;
}

export function parseExchangeList(csv?: string | null): ExchangeId[] {
  return parseStrictExchanges(csv);
}

function parseTupleLevels(rows: ReadonlyArray<ReadonlyArray<string | number>>): BookLevel[] {
  const levels: BookLevel[] = [];
  for (const row of rows) {
    const price = Number(row[0]);
    const size = Number(row[1]);
    if (Number.isFinite(price) && Number.isFinite(size) && price > 0 && size > 0) {
      levels.push({ price, size });
    }
  }
  return levels;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function finalizeBook(
  exchange: ExchangeId,
  market: string,
  symbol: string,
  bids: BookLevel[],
  asks: BookLevel[],
  started: number,
): NormalizedOrderBook {
  const bestBid = bids[0]?.price;
  const bestAsk = asks[0]?.price;
  const spreadBps =
    bestBid !== undefined && bestAsk !== undefined && bestBid > 0
      ? round(((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 10_000, 3)
      : null;
  const topBidDepthUsd = round(bids.reduce((sum, l) => sum + l.price * l.size, 0), 2);
  const topAskDepthUsd = round(asks.reduce((sum, l) => sum + l.price * l.size, 0), 2);
  return {
    exchange,
    market,
    symbol,
    bids,
    asks,
    spreadBps,
    topBidDepthUsd,
    topAskDepthUsd,
    latencyMs: Math.round(performance.now() - started),
    timestampMs: Date.now(),
  };
}

export async function fetchOrderBook(
  exchange: ExchangeId,
  rawSymbol: string,
  rawDepth = 10,
): Promise<NormalizedOrderBook> {
  const base = validateSymbol(rawSymbol, 'symbol');
  const depth = validateIntegerRange(rawDepth, 'depth', 1, 50, 10);
  const started = performance.now();

  switch (exchange) {
    case 'hyperliquid': {
      const client = getPublicClient('hyperliquid');
      const book = await client.getOrderBook({ coin: base });
      if (!book?.levels) {
        throw new Error(`No order book returned for ${base} on Hyperliquid`);
      }
      const [rawBids, rawAsks] = book.levels;
      return finalizeBook(
        exchange,
        `${base}-PERP`,
        base,
        rawBids.slice(0, depth).map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        rawAsks.slice(0, depth).map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        started,
      );
    }

    case 'binance': {
      const client = getPublicClient('binance');
      const market = `${base}USDT`;
      const book = await client.getOrderBook({ symbol: market, limit: Math.min(depth, 100) });
      return finalizeBook(
        exchange,
        market,
        base,
        parseTupleLevels(book.bids).slice(0, depth),
        parseTupleLevels(book.asks).slice(0, depth),
        started,
      );
    }

    case 'bybit': {
      const client = getPublicClient('bybit');
      const market = `${base}USDT`;
      const res = await client.getOrderbook({
        category: 'spot',
        symbol: market,
        limit: Math.min(depth, 100),
      });
      return finalizeBook(
        exchange,
        market,
        base,
        parseTupleLevels(res.result.b).slice(0, depth),
        parseTupleLevels(res.result.a).slice(0, depth),
        started,
      );
    }

    case 'okx': {
      const client = getPublicClient('okx');
      const market = `${base}-USDT`;
      const books = await client.getOrderBook({ instId: market, sz: String(Math.min(depth, 100)) });
      const first = books[0];
      if (!first) {
        throw new Error(`No order book returned for ${market} on OKX`);
      }
      return finalizeBook(
        exchange,
        market,
        base,
        parseTupleLevels(first.bids).slice(0, depth),
        parseTupleLevels(first.asks).slice(0, depth),
        started,
      );
    }

    case 'bitget': {
      const client = getPublicClient('bitget');
      const market = `${base}USDT`;
      const res = await client.getSpotOrderBookDepth({
        symbol: market,
        type: 'step0',
        limit: String(Math.min(depth, 100)),
      });
      return finalizeBook(
        exchange,
        market,
        base,
        parseTupleLevels(res.data.bids).slice(0, depth),
        parseTupleLevels(res.data.asks).slice(0, depth),
        started,
      );
    }

    case 'kucoin': {
      const client = getPublicClient('kucoin');
      const market = `${base}-USDT`;
      const res = await client.getOrderBookLevel100({ symbol: market });
      return finalizeBook(
        exchange,
        market,
        base,
        parseTupleLevels(res.data.bids).slice(0, depth),
        parseTupleLevels(res.data.asks).slice(0, depth),
        started,
      );
    }

    case 'gateio': {
      const client = getPublicClient('gateio');
      const market = `${base}_USDT`;
      const book = await client.getSpotOrderBook({
        currency_pair: market,
        limit: Math.min(depth, 100),
      });
      return finalizeBook(
        exchange,
        market,
        base,
        parseTupleLevels(book.bids).slice(0, depth),
        parseTupleLevels(book.asks).slice(0, depth),
        started,
      );
    }

    case 'coinbase': {
      const client = getPublicClient('coinbase');
      const market = `${base}-USD`;
      const res = await client.getPublicProductBook({
        product_id: market,
        limit: Math.min(depth, 100),
      });
      return finalizeBook(
        exchange,
        market,
        base,
        res.pricebook.bids
          .slice(0, depth)
          .map((l) => ({ price: Number(l.price), size: Number(l.size) })),
        res.pricebook.asks
          .slice(0, depth)
          .map((l) => ({ price: Number(l.price), size: Number(l.size) })),
        started,
      );
    }

    case 'kraken': {
      const client = getPublicClient('kraken');
      const krakenBase = base === 'BTC' ? 'XBT' : base;
      const market = `${krakenBase}USD`;
      const res = await client.getOrderBook({ pair: market, count: Math.min(depth, 100) });
      const pairKey = Object.keys(res.result)[0];
      if (!pairKey) {
        throw new Error(`No order book returned for ${market} on Kraken`);
      }
      const book = res.result[pairKey];
      return finalizeBook(
        exchange,
        pairKey,
        base,
        parseTupleLevels(book.bids).slice(0, depth),
        parseTupleLevels(book.asks).slice(0, depth),
        started,
      );
    }

    case 'htx': {
      const client = getPublicClient('htx');
      const market = `${base.toLowerCase()}usdt`;
      const res = await client.getMarketDepth({ symbol: market, type: 'step0', depth: 20 });
      return finalizeBook(
        exchange,
        market.toUpperCase(),
        base,
        parseTupleLevels(res.tick.bids).slice(0, depth),
        parseTupleLevels(res.tick.asks).slice(0, depth),
        started,
      );
    }
  }
}

export async function comparePrices(
  rawSymbol: string,
  exchanges: readonly ExchangeId[] = ALL_EXCHANGES,
  timeoutMs = 10_000,
): Promise<ComparePricesResult> {
  const symbol = validateSymbol(rawSymbol, 'symbol');
  const targets = exchanges.length > 0 ? dedupeExchanges(exchanges) : [...ALL_EXCHANGES];

  const settled = await Promise.allSettled(
    targets.map((ex) =>
      withTimeout(fetchOrderBook(ex, symbol, 5), timeoutMs, `${ex} ticker`),
    ),
  );

  const tickers: ExchangeTicker[] = [];
  const errors: ExchangeError[] = [];

  settled.forEach((outcome, index) => {
    const exchange = targets[index];
    if (outcome.status === 'fulfilled') {
      const book = outcome.value;
      const bestBid = book.bids[0]?.price;
      const bestAsk = book.asks[0]?.price;
      if (bestBid === undefined || bestAsk === undefined) {
        errors.push({ exchange, message: `Empty order book for ${book.market}` });
        return;
      }
      const midPrice = round((bestBid + bestAsk) / 2, 6);
      tickers.push({
        exchange,
        market: book.market,
        symbol: book.symbol,
        bestBid,
        bestAsk,
        midPrice,
        spreadBps: book.spreadBps ?? 0,
        latencyMs: book.latencyMs,
      });
    } else {
      const message =
        outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
      errors.push({ exchange, message });
    }
  });

  tickers.sort((a, b) => a.midPrice - b.midPrice);

  let bestBid: ExchangeTicker | null = null;
  let bestAsk: ExchangeTicker | null = null;
  for (const t of tickers) {
    if (!bestBid || t.bestBid > bestBid.bestBid) bestBid = t;
    if (!bestAsk || t.bestAsk < bestAsk.bestAsk) bestAsk = t;
  }

  let crossExchangeSpreadBps: number | null = null;
  if (tickers.length >= 2) {
    const low = tickers[0].midPrice;
    const high = tickers[tickers.length - 1].midPrice;
    if (low > 0) {
      crossExchangeSpreadBps = round(((high - low) / low) * 10_000, 2);
    }
  }

  return {
    symbol,
    tickers,
    errors,
    bestBidExchange: bestBid?.exchange ?? null,
    bestBidPrice: bestBid?.bestBid ?? null,
    bestAskExchange: bestAsk?.exchange ?? null,
    bestAskPrice: bestAsk?.bestAsk ?? null,
    crossExchangeSpreadBps,
    fetchedAt: new Date().toISOString(),
  };
}
