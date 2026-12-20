import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Next.js Crypto Dashboard',
  description:
    'Live Hyperliquid and 10-exchange crypto market data in Next.js 15, served from Route Handlers with the Siebly SDKs.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
