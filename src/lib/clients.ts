import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';
import type { ExchangeId } from './types';

export interface PublicClientMap {
  hyperliquid: HyperliquidClient;
  binance: BinanceClient;
  bybit: BybitClient;
  okx: OkxClient;
  bitget: BitgetClient;
  kucoin: KucoinSpotClient;
  gateio: GateClient;
  coinbase: CBAdvancedTradeClient;
  kraken: KrakenSpotClient;
  htx: HtxSpotClient;
}

const clientFactories: { [K in ExchangeId]: () => PublicClientMap[K] } = {
  hyperliquid: () => new HyperliquidClient(),
  binance: () => new BinanceClient(),
  bybit: () => new BybitClient(),
  okx: () => new OkxClient(),
  bitget: () => new BitgetClient(),
  kucoin: () => new KucoinSpotClient(),
  gateio: () => new GateClient(),
  coinbase: () => new CBAdvancedTradeClient(),
  kraken: () => new KrakenSpotClient(),
  htx: () => new HtxSpotClient(),
};

const clientCache: Partial<PublicClientMap> = {};

/**
 * Returns a lazily initialised, cached public Siebly SDK REST client for the
 * given exchange so Route Handlers reuse connections across requests.
 */
export function getPublicClient<K extends ExchangeId>(exchange: K): PublicClientMap[K] {
  const cached = clientCache[exchange];
  if (cached) return cached;
  const created = clientFactories[exchange]();
  clientCache[exchange] = created;
  return created;
}

export function getHyperliquidClient(): HyperliquidClient {
  return getPublicClient('hyperliquid');
}

export function publicClientCacheSize(): number {
  return Object.keys(clientCache).length;
}

export function clearClientCache(): void {
  for (const key of Object.keys(clientCache) as ExchangeId[]) {
    delete clientCache[key];
  }
}
