import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'ROB RUN — Espace privé', template: '%s · ROB RUN' },
  description: 'Plateforme privée ROB RUN réservée aux membres du serveur Discord.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#09090b', colorScheme: 'dark' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
