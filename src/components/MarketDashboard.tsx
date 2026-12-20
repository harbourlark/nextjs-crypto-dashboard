'use client';

import { useEffect, useState } from 'react';
import type { ExchangeTicker, HyperliquidPerp, MidPriceUpdate, NormalizedOrderBook } from '@/lib/types';

const SYMBOLS = ['BTC', 'ETH', 'SOL'] as const;
const STREAM_COINS = 'BTC,ETH,SOL,HYPE';

interface PricesResponse {
  tickers: ExchangeTicker[];
  errors: { exchange: string; message: string }[];
  min: number | null;
  max: number | null;
  spreadBps: number | null;
}

function fmt(value: number | null | undefined, dp = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return value.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

function usd(value: number): string {
  if (value >= 1e9) return `$${fmt(value / 1e9)}B`;
  if (value >= 1e6) return `$${fmt(value / 1e6)}M`;
  return `$${fmt(value, 0)}`;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return (await res.json()) as T;
}

function usePolling<T>(url: string, intervalMs: number): { data: T | null; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const load = (): void => {
      getJson<T>(url)
        .then((next) => {
          if (!active) return;
          setData(next);
          setError(null);
        })
        .catch((err: unknown) => active && setError(err instanceof Error ? err.message : String(err)));
    };
    load();
    const timer = setInterval(load, intervalMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [url, intervalMs]);
  return { data, error };
}

function LiveMids() {
  const [mids, setMids] = useState<Record<string, number>>({});
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const source = new EventSource(`/api/hyperliquid/stream?coins=${STREAM_COINS}`);
    source.addEventListener('ready', () => setConnected(true));
    source.addEventListener('mids', (event: MessageEvent<string>) => {
      const updates = JSON.parse(event.data) as MidPriceUpdate[];
      setMids((prev) => {
        const next = { ...prev };
        for (const u of updates) next[u.coin] = u.mid;
        return next;
      });
    });
    source.onerror = () => setConnected(false);
    return () => source.close();
  }, []);
  return (
    <div className="mids">
      <span className="muted">
        <span className={connected ? 'dot on' : 'dot'} />
        {connected ? 'Live' : 'Connecting'}
      </span>
      {STREAM_COINS.split(',').map((coin) => (
        <span key={coin} className="mid">
          <b>{coin}</b>
          {fmt(mids[coin], coin === 'BTC' || coin === 'ETH' ? 1 : 3)}
        </span>
      ))}
    </div>
  );
}

function PriceTable() {
  const [symbol, setSymbol] = useState<(typeof SYMBOLS)[number]>('BTC');
  const { data, error } = usePolling<PricesResponse>(`/api/prices?symbol=${symbol}`, 10_000);
  const tickers = data ? [...data.tickers].sort((a, b) => b.midPrice - a.midPrice) : [];
  return (
    <section className="panel">
      <h2>
        <span>Cross-exchange {symbol} ({tickers.length}/10)</span>
        <select value={symbol} onChange={(e) => setSymbol(e.target.value as (typeof SYMBOLS)[number])}>
          {SYMBOLS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </h2>
      <table>
        <thead>
          <tr><th>Exchange</th><th>Market</th><th>Bid</th><th>Ask</th><th>Spread bps</th><th>ms</th></tr>
        </thead>
        <tbody>
          {tickers.map((t) => (
            <tr key={t.exchange}>
              <td>{t.exchange}</td>
              <td className="muted">{t.market}</td>
              <td>{fmt(t.bestBid)}</td>
              <td>{fmt(t.bestAsk)}</td>
              <td>{fmt(t.spreadBps)}</td>
              <td className="muted">{t.latencyMs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data && <p className="muted">Range {fmt(data.min)} to {fmt(data.max)}, {fmt(data.spreadBps)} bps across venues</p>}
      {error && <p className="err">{error}</p>}
      {data?.errors.map((e) => <p key={e.exchange} className="err">{e.exchange}: {e.message}</p>)}
    </section>
  );
}

function PerpsTable() {
  const { data, error } = usePolling<{ perps: HyperliquidPerp[] }>('/api/hyperliquid/perps?coins=BTC,ETH,SOL,HYPE', 15_000);
  return (
    <section className="panel">
      <h2><span>Hyperliquid perps</span></h2>
      <table>
        <thead>
          <tr><th>Coin</th><th>Mark</th><th>Funding 1h</th><th>APR %</th><th>OI</th><th>24h vol</th></tr>
        </thead>
        <tbody>
          {data?.perps.map((p) => (
            <tr key={p.coin}>
              <td>{p.coin}</td>
              <td>{fmt(p.markPrice, p.markPrice < 100 ? 3 : 1)}</td>
              <td className={p.fundingRateHourly >= 0 ? 'up' : 'down'}>{(p.fundingRateHourly * 100).toFixed(4)}%</td>
              <td className={p.fundingAprPercent >= 0 ? 'up' : 'down'}>{fmt(p.fundingAprPercent)}</td>
              <td>{usd(p.openInterestUsd)}</td>
              <td>{usd(p.dayVolumeUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="err">{error}</p>}
    </section>
  );
}

function OrderBook() {
  const [symbol, setSymbol] = useState<(typeof SYMBOLS)[number]>('ETH');
  const { data, error } = usePolling<NormalizedOrderBook>(`/api/orderbook?exchange=hyperliquid&symbol=${symbol}&depth=8`, 3_000);
  return (
    <section className="panel">
      <h2>
        <span>Hyperliquid L2 {symbol} {data ? `(${fmt(data.spreadBps)} bps)` : ''}</span>
        <select value={symbol} onChange={(e) => setSymbol(e.target.value as (typeof SYMBOLS)[number])}>
          {SYMBOLS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </h2>
      <table>
        <thead>
          <tr><th>Bid size</th><th>Bid</th><th>Ask</th><th>Ask size</th></tr>
        </thead>
        <tbody>
          {data?.bids.map((bid, i) => (
            <tr key={i}>
              <td>{fmt(bid.size, 3)}</td>
              <td className="up">{fmt(bid.price)}</td>
              <td className="down">{fmt(data.asks[i]?.price)}</td>
              <td>{fmt(data.asks[i]?.size, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="err">{error}</p>}
    </section>
  );
}

export function MarketDashboard() {
  return (
    <>
      <LiveMids />
      <div className="grid">
        <PriceTable />
        <PerpsTable />
        <OrderBook />
      </div>
    </>
  );
}
