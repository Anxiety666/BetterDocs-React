import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { PUBLIC_PATHS, isPublicPath } from '../src/lib/constants';
import { readLegalInfo } from '../src/lib/legal';
import { middleware } from '../src/middleware';

describe('phase 6.1 : pages légales publiques', () => {
  it('les deux pages légales sont publiques, sans rendre une autre page privée', () => {
    expect(isPublicPath('/conditions-utilisation')).toBe(true);
    expect(isPublicPath('/confidentialite')).toBe(true);
    expect([...PUBLIC_PATHS].sort()).toEqual(['/acces-refuse', '/conditions-utilisation', '/confidentialite', '/connexion']);
    for (const p of [
      '/tableau-de-bord',
      '/membres',
      '/classement',
      '/finances',
      '/banque',
      '/annonces',
      '/profil',
      '/admin',
      '/admin/audit',
      '/confidentialite/x',
      '/confidentialite/',
      '/conditions-utilisation/admin',
    ])
      expect(isPublicPath(p), p).toBe(false);
  });

  it('les illustrations statiques /scenes/ sont publiques (page de connexion), sans rendre un faux chemin privé public', () => {
    expect(isPublicPath('/scenes/login.webp')).toBe(true);
    expect(middleware(new NextRequest('http://localhost:3000/scenes/login.webp')).status).toBe(200);
    for (const p of ['/scenes', '/scene', '/scenesx/login.webp', '/membres/scenes/x']) expect(isPublicPath(p), p).toBe(false);
  });

  it('le middleware ne redirige pas les pages légales sans cookie, mais redirige toujours les pages privées', () => {
    for (const p of ['/conditions-utilisation', '/confidentialite']) {
      const res = middleware(new NextRequest(`http://localhost:3000${p}`));
      expect(res.status, p).toBe(200);
    }
    for (const p of ['/membres', '/banque', '/admin/audit', '/profil']) {
      const res = middleware(new NextRequest(`http://localhost:3000${p}`));
      expect(res.status, p).toBe(307);
      expect(res.headers.get('location')).toContain('/connexion');
    }
  });

  it('les coordonnées viennent de l’environnement : jamais de valeur inventée', () => {
    expect(readLegalInfo({})).toEqual({ publisher: null, email: null });
    expect(readLegalInfo({ LEGAL_CONTACT_EMAIL: 'pas-un-email', LEGAL_PUBLISHER_NAME: '  ' })).toEqual({ publisher: null, email: null });
    expect(readLegalInfo({ LEGAL_CONTACT_EMAIL: 'contact@example.org', LEGAL_PUBLISHER_NAME: ' Équipe ' })).toEqual({
      publisher: 'Équipe',
      email: 'contact@example.org',
    });
  });
});
