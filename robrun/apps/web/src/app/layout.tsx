import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { FeedbackProvider } from '@/components/feedback';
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
  };
}

export const viewport: Viewport = { themeColor: '#0a0a0b', colorScheme: 'dark' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const site = await loadPublicSettings();
  return (
    <html lang="fr" style={themeVars(site.primaryColor)}>
      <body>
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
