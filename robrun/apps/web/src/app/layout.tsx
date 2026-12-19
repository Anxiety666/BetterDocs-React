import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { FeedbackProvider } from '@/components/feedback';
import { PwaRegister } from '@/components/pwa-register';
import { themeVars } from '@/lib/site-theme';
import { loadPublicSettings } from '@/server/site';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/oxanium';
import './globals.css';

// L'identité visuelle (nom, couleur, logo) vient de la base : le rendu ne peut donc pas être figé au moment de la construction.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const site = await loadPublicSettings();
  return {
    title: { default: `${site.displayName} — Espace privé`, template: `%s · ${site.displayName}` },
    description: `Plateforme privée ${site.displayName} réservée aux membres du serveur Discord.`,
    robots: { index: false, follow: false },
    applicationName: site.displayName,
    appleWebApp: { capable: true, title: site.displayName, statusBarStyle: 'black-translucent' },
    formatDetection: { telephone: false },
    icons: { apple: '/pwa/apple-touch-icon.png' },
  };
}

export const viewport: Viewport = { themeColor: '#0a0a0b', colorScheme: 'dark', viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const site = await loadPublicSettings();
  return (
    <html lang="fr" style={themeVars(site.primaryColor)}>
      <body>
        <FeedbackProvider>{children}</FeedbackProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
