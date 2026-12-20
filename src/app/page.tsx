import { MarketDashboard } from '@/components/MarketDashboard';

export default function Page() {
  return (
    <main className="wrap">
      <header className="top">
        <h1>Next.js Crypto Dashboard</h1>
        <p className="muted">
          Hyperliquid perps and 10 exchanges, fetched server-side with the{' '}
          <a href="https://siebly.io">Siebly</a> SDKs.
        </p>
      </header>
      <MarketDashboard />
      <footer className="muted foot">
        Docs: <a href="https://docs.siebly.com/">docs.siebly.com</a> · <a href="https://siebly.com">siebly.com</a>
      </footer>
    </main>
  );
}
