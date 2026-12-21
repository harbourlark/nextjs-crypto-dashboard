import type {
  ComparePricesResult,
  ExchangeId,
  HyperliquidPerp,
  NormalizedOrderBook,
} from './types';

export interface OrderBookImbalance {
  exchange: ExchangeId;
  symbol: string;
  market: string;
  levelsEvaluated: number;
  bidDepthUsd: number;
  askDepthUsd: number;
  totalDepthUsd: number;
  imbalanceRatio: number;
  dominantSide: 'bids' | 'asks' | 'balanced';
  weightedMidPrice: number | null;
  spreadBps: number | null;
}

export interface VenueDeviation {
  exchange: ExchangeId;
  midPrice: number;
  deviationFromMedianBps: number;
  spreadBps: number;
  latencyMs: number;
}

export interface CrossExchangeSpreadSummary {
  symbol: string;
  venueCount: number;
  bestBidExchange: ExchangeId | null;
  bestBidPrice: number | null;
  bestAskExchange: ExchangeId | null;
  bestAskPrice: number | null;
  medianMidPrice: number | null;
  midRangeBps: number | null;
  crossedSpreadBps: number | null;
  venueDeviations: VenueDeviation[];
}

export interface FundingExtremesOptions {
  minVolumeUsd?: number;
  topN?: number;
}

export interface FundingExtremesSummary {
  totalMarkets: number;
  qualifyingMarkets: number;
  minVolumeUsd: number;
  averageFundingAprPercent: number | null;
  highestPositive: HyperliquidPerp[];
  mostNegative: HyperliquidPerp[];
}

function round(value: number, dp = 4): number {
  const factor = 10 ** dp;
  return Math.round(value * factor) / factor;
}

export function computeOrderBookImbalance(
  book: NormalizedOrderBook,
  levels = 5,
): OrderBookImbalance {
  const safeLevels = Math.max(1, Math.min(50, Math.floor(levels)));
  const bids = book.bids.slice(0, safeLevels);
  const asks = book.asks.slice(0, safeLevels);

  const bidDepthUsd = bids.reduce((sum, lvl) => sum + lvl.price * lvl.size, 0);
  const askDepthUsd = asks.reduce((sum, lvl) => sum + lvl.price * lvl.size, 0);
  const totalDepthUsd = bidDepthUsd + askDepthUsd;
  const imbalanceRatio = totalDepthUsd > 0 ? (bidDepthUsd - askDepthUsd) / totalDepthUsd : 0;

  let dominantSide: 'bids' | 'asks' | 'balanced' = 'balanced';
  if (imbalanceRatio > 0.05) dominantSide = 'bids';
  else if (imbalanceRatio < -0.05) dominantSide = 'asks';

  const topBid = bids[0];
  const topAsk = asks[0];
  let weightedMidPrice: number | null = null;
  if (topBid && topAsk) {
    const topSize = topBid.size + topAsk.size;
    weightedMidPrice =
      topSize > 0
        ? round((topBid.price * topAsk.size + topAsk.price * topBid.size) / topSize, 6)
        : round((topBid.price + topAsk.price) / 2, 6);
  }

  return {
    exchange: book.exchange,
    symbol: book.symbol,
    market: book.market,
    levelsEvaluated: Math.max(bids.length, asks.length),
    bidDepthUsd: round(bidDepthUsd, 2),
    askDepthUsd: round(askDepthUsd, 2),
    totalDepthUsd: round(totalDepthUsd, 2),
    imbalanceRatio: round(imbalanceRatio, 4),
    dominantSide,
    weightedMidPrice,
    spreadBps: book.spreadBps,
  };
}

export function summariseCrossExchangeSpread(
  result: ComparePricesResult,
): CrossExchangeSpreadSummary {
  const tickers = result.tickers;
  if (tickers.length === 0) {
    return {
      symbol: result.symbol,
      venueCount: 0,
      bestBidExchange: null,
      bestBidPrice: null,
      bestAskExchange: null,
      bestAskPrice: null,
      medianMidPrice: null,
      midRangeBps: null,
      crossedSpreadBps: null,
      venueDeviations: [],
    };
  }

  const sortedMids = [...tickers].map((t) => t.midPrice).sort((a, b) => a - b);
  const midIdx = Math.floor(sortedMids.length / 2);
  const medianMidPrice =
    sortedMids.length % 2 === 1
      ? sortedMids[midIdx]
      : (sortedMids[midIdx - 1] + sortedMids[midIdx]) / 2;

  const minMid = sortedMids[0];
  const maxMid = sortedMids[sortedMids.length - 1];
  const midRangeBps = minMid > 0 ? round(((maxMid - minMid) / minMid) * 1e4, 2) : null;

  const crossedSpreadBps =
    result.bestBidPrice !== null &&
    result.bestAskPrice !== null &&
    result.bestAskPrice > 0
      ? round(((result.bestBidPrice - result.bestAskPrice) / result.bestAskPrice) * 1e4, 2)
      : null;

  const venueDeviations: VenueDeviation[] = tickers
    .map((t) => ({
      exchange: t.exchange,
      midPrice: t.midPrice,
      deviationFromMedianBps:
        medianMidPrice > 0 ? round(((t.midPrice - medianMidPrice) / medianMidPrice) * 1e4, 2) : 0,
      spreadBps: t.spreadBps,
      latencyMs: t.latencyMs,
    }))
    .sort((a, b) => Math.abs(b.deviationFromMedianBps) - Math.abs(a.deviationFromMedianBps));

  return {
    symbol: result.symbol,
    venueCount: tickers.length,
    bestBidExchange: result.bestBidExchange,
    bestBidPrice: result.bestBidPrice,
    bestAskExchange: result.bestAskExchange,
    bestAskPrice: result.bestAskPrice,
    medianMidPrice: round(medianMidPrice, 6),
    midRangeBps,
    crossedSpreadBps,
    venueDeviations,
  };
}

export function rankHyperliquidFundingExtremes(
  perps: readonly HyperliquidPerp[],
  options: FundingExtremesOptions = {},
): FundingExtremesSummary {
  const minVolumeUsd = Math.max(0, options.minVolumeUsd ?? 0);
  const topN = Math.max(1, Math.min(25, Math.floor(options.topN ?? 5)));

  const qualifying = perps.filter(
    (p) => Number.isFinite(p.fundingAprPercent) && p.dayVolumeUsd >= minVolumeUsd,
  );

  const averageFundingAprPercent =
    qualifying.length > 0
      ? round(
          qualifying.reduce((sum, p) => sum + p.fundingAprPercent, 0) / qualifying.length,
          4,
        )
      : null;

  const highestPositive = [...qualifying]
    .sort((a, b) => b.fundingAprPercent - a.fundingAprPercent)
    .slice(0, topN);

  const mostNegative = [...qualifying]
    .sort((a, b) => a.fundingAprPercent - b.fundingAprPercent)
    .slice(0, topN);

  return {
    totalMarkets: perps.length,
    qualifyingMarkets: qualifying.length,
    minVolumeUsd,
    averageFundingAprPercent,
    highestPositive,
    mostNegative,
  };
}
