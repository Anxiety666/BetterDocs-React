import type { MetadataRoute } from 'next';
import { loadPublicSettings } from '@/server/site';

// Le nom et la couleur viennent de la base (marque centralisée) : le manifeste ne peut pas être figé à la construction.
export const dynamic = 'force-dynamic';

/** Manifeste de l'application installable : aucune donnée de membre, aucune URL privée à part le point d'entrée. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const site = await loadPublicSettings();
  return {
    id: '/',
    name: `${site.displayName} — Espace privé`,
    short_name: site.displayName.slice(0, 12),
    description: `Espace privé ${site.displayName} réservé aux membres du serveur Discord.`,
    lang: 'fr',
    dir: 'ltr',
    start_url: '/tableau-de-bord',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0a0a0b',
    theme_color: '#0a0a0b',
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'En partie', short_name: 'En partie', url: '/en-partie' },
      { name: 'Opérations', short_name: 'Opérations', url: '/commandement' },
      { name: 'Encyclopédie', short_name: 'Encyclopédie', url: '/encyclopedie' },
    ],
  };
}
