import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  computeOrderBookImbalance,
  summariseCrossExchangeSpread,
  rankHyperliquidFundingExtremes,
} = require('../.test-dist/analytics.js');
const {
  ValidationError,
  validateSymbol,
  validateExchangeId,
  parseStrictExchanges,
  validateIntegerRange,
  validateNumberRange,
  validateEvmAddress,
} = require('../.test-dist/validation.js');

test('computeOrderBookImbalance identifies bid-heavy order book and weighted mid', () => {
  const res = computeOrderBookImbalance(
    {
      exchange: 'hyperliquid',
      market: 'BTC',
      symbol: 'BTC',
      bids: [
        { price: 100, size: 10 },
        { price: 99, size: 5 },
      ],
      asks: [
        { price: 101, size: 2 },
        { price: 102, size: 1 },
      ],
      spreadBps: 99.5,
      topBidDepthUsd: 1000,
      topAskDepthUsd: 202,
      latencyMs: 12,
      timestampMs: 1700000000000,
    },
    2,
  );
  assert.equal(res.dominantSide, 'bids');
  assert.equal(res.bidDepthUsd, 1495);
  assert.equal(res.askDepthUsd, 304);
  assert.ok(res.imbalanceRatio > 0.6);
  assert.ok(res.weightedMidPrice !== null && res.weightedMidPrice > 100.5);
});

test('computeOrderBookImbalance returns balanced for symmetric books', () => {
  const res = computeOrderBookImbalance(
    {
      exchange: 'binance',
      market: 'ETHUSDT',
      symbol: 'ETH',
      bids: [{ price: 2000, size: 1 }],
      asks: [{ price: 2002, size: 1 }],
      spreadBps: 10,
      topBidDepthUsd: 2000,
      topAskDepthUsd: 2002,
      latencyMs: 10,
      timestampMs: 1700000000000,
    },
    5,
  );
  assert.equal(res.dominantSide, 'balanced');
  assert.equal(res.levelsEvaluated, 1);
  assert.equal(res.weightedMidPrice, 2001);
});

test('summariseCrossExchangeSpread computes median, range, crossed spread and deviations', () => {
  const summary = summariseCrossExchangeSpread({
    symbol: 'BTC',
    tickers: [
      { exchange: 'hyperliquid', market: 'BTC', symbol: 'BTC', bestBid: 100010, bestAsk: 100020, midPrice: 100015, spreadBps: 1, latencyMs: 20 },
      { exchange: 'binance', market: 'BTCUSDT', symbol: 'BTC', bestBid: 100000, bestAsk: 100005, midPrice: 100002.5, spreadBps: 0.5, latencyMs: 25 },
      { exchange: 'okx', market: 'BTC-USDT', symbol: 'BTC', bestBid: 99990, bestAsk: 99995, midPrice: 99992.5, spreadBps: 0.5, latencyMs: 30 },
    ],
    errors: [],
    bestBidExchange: 'hyperliquid',
    bestBidPrice: 100010,
    bestAskExchange: 'okx',
    bestAskPrice: 99995,
    crossExchangeSpreadBps: 1.5,
    fetchedAt: '2026-12-21T00:00:00.000Z',
  });

  assert.equal(summary.venueCount, 3);
  assert.equal(summary.medianMidPrice, 100002.5);
  assert.ok(summary.midRangeBps !== null && summary.midRangeBps > 2);
  assert.ok(summary.crossedSpreadBps !== null && summary.crossedSpreadBps > 1);
  assert.equal(summary.venueDeviations.length, 3);
  assert.equal(summary.venueDeviations[0].exchange, 'hyperliquid');
});

test('summariseCrossExchangeSpread handles empty ticker list safely', () => {
  const summary = summariseCrossExchangeSpread({
    symbol: 'BTC',
    tickers: [],
    errors: [],
    bestBidExchange: null,
    bestBidPrice: null,
    bestAskExchange: null,
    bestAskPrice: null,
    crossExchangeSpreadBps: null,
    fetchedAt: '2026-12-21T00:00:00.000Z',
  });
  assert.equal(summary.venueCount, 0);
  assert.equal(summary.medianMidPrice, null);
  assert.deepEqual(summary.venueDeviations, []);
});

test('rankHyperliquidFundingExtremes filters by volume and ranks highest/lowest APR', () => {
  const perps = [
    { coin: 'BTC', markPrice: 90000, midPrice: 90000, oraclePrice: 90000, fundingRateHourly: 0.00005, fundingAprPercent: 43.8, openInterestUsd: 1e9, dayVolumeUsd: 2e9 },
    { coin: 'ETH', markPrice: 3000, midPrice: 3000, oraclePrice: 3000, fundingRateHourly: -0.00002, fundingAprPercent: -17.52, openInterestUsd: 5e8, dayVolumeUsd: 8e8 },
    { coin: 'SOL', markPrice: 180, midPrice: 180, oraclePrice: 180, fundingRateHourly: 0.00001, fundingAprPercent: 8.76, openInterestUsd: 2e8, dayVolumeUsd: 4e8 },
    { coin: 'ILLIQUID', markPrice: 1, midPrice: 1, oraclePrice: 1, fundingRateHourly: 0.001, fundingAprPercent: 876, openInterestUsd: 1000, dayVolumeUsd: 5000 },
  ];
  const ranked = rankHyperliquidFundingExtremes(perps, { minVolumeUsd: 1_000_000, topN: 2 });
  assert.equal(ranked.totalMarkets, 4);
  assert.equal(ranked.qualifyingMarkets, 3);
  assert.equal(ranked.highestPositive[0].coin, 'BTC');
  assert.equal(ranked.mostNegative[0].coin, 'ETH');
  assert.ok(ranked.averageFundingAprPercent !== null);
});

test('validation helpers normalize symbols, dedupe exchanges, and throw ValidationError on invalid input', () => {
  assert.equal(validateSymbol('btc-usdt'), 'BTC');
  assert.equal(validateExchangeId('Hyperliquid'), 'hyperliquid');
  assert.deepEqual(parseStrictExchanges('hyperliquid,binance,hyperliquid,htx'), ['hyperliquid', 'binance', 'htx']);
  assert.equal(validateIntegerRange('10', 'depth', 1, 50, 5), 10);
  assert.equal(validateNumberRange('250000', 'minVolumeUsd', 0, 1e12, 1e6), 250000);
  assert.equal(validateNumberRange(null, 'minVolumeUsd', 0, 1e12, 1e6), 1e6);

  assert.throws(() => validateSymbol('!!!'), ValidationError);
  assert.throws(() => validateExchangeId('unknownex'), ValidationError);
  assert.throws(() => validateIntegerRange('999', 'depth', 1, 50, 10), ValidationError);
  assert.throws(() => validateNumberRange('-1', 'minVolumeUsd', 0, 1e12, 1e6), ValidationError);
  assert.throws(() => validateNumberRange('NaN', 'minVolumeUsd', 0, 1e12, 1e6), ValidationError);
  assert.throws(() => validateEvmAddress('not-an-address'), ValidationError);
});
