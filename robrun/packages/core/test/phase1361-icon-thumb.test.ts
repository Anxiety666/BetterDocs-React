import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUTOMATION_GROUP_ICON,
  DISCORD_BANNERS,
  MESSAGE_ICON,
  bannerImage,
  buildDiscordAnnouncement,
  buildWipeMessage,
  iconThumbnail,
} from '../src';

describe('vignettes Discord (13.6.1)', () => {
  it('n’existe que sur un site https sans identifiants ni requête', () => {
    expect(iconThumbnail('https://exemple.test', 'notif-cloche')).toEqual({ url: 'https://exemple.test/icons/notif-cloche-128.webp' });
    expect(iconThumbnail('https://exemple.test/clan/', 'cc-wipe', 64)).toEqual({ url: 'https://exemple.test/clan/icons/cc-wipe-64.webp' });
    for (const bad of [
      'http://exemple.test',
      'https://u:p@exemple.test',
      'https://exemple.test/?a=1',
      'https://exemple.test/#x',
      'nimporte',
      '',
      null,
      undefined,
    ]) {
      expect(iconThumbnail(bad as string | null, 'cc-wipe')).toBeNull();
    }
    expect(iconThumbnail('https://exemple.test', '../secret')).toBeNull();
  });

  it('toutes les icônes utilisées sont au manifeste', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '../../../apps/web/src/lib/game-icons.manifest.json'), 'utf8')) as {
      available: string[];
    };
    for (const id of [...Object.values(AUTOMATION_GROUP_ICON), ...Object.values(MESSAGE_ICON)]) expect(manifest.available).toContain(id);
  });

  it('une annonce garde son contenu : la vignette est seulement ajoutée en https', () => {
    const base = {
      title: 'Titre',
      content: 'Texte',
      importance: 'INFO',
      author: 'Capitaine',
      publishAt: new Date('2027-01-01T10:00:00Z'),
      siteName: 'Clan',
      primaryColor: '#c0392b',
      mentionRoleId: null,
    } as unknown as Parameters<typeof buildDiscordAnnouncement>[0];
    const sans = buildDiscordAnnouncement({ ...base, siteUrl: 'http://localhost:3000' });
    const avec = buildDiscordAnnouncement({ ...base, siteUrl: 'https://exemple.test' });
    interface E {
      thumbnail?: { url: string };
      url?: string;
      fields?: unknown;
    }
    const e1 = sans.embeds[0] as E;
    const e2 = avec.embeds[0] as E;
    expect(e1.thumbnail).toBeUndefined();
    expect(e2.thumbnail?.url).toBe('https://exemple.test/icons/notif-cloche-128.webp');
    const strip = (e: E) => ({ ...e, thumbnail: undefined, url: undefined, fields: undefined });
    expect(strip(e2)).toEqual(strip(e1));
  });
  it('rappel et départ ont leur icône dédiée', () => {
    expect(MESSAGE_ICON.reminder).toBe('notif-rappel');
    expect(MESSAGE_ICON.departure).toBe('notif-depart');
  });
});

describe('bannières Discord (13.6.1, catalogue complémentaire)', () => {
  const ROOT = join(__dirname, '..', '..', '..');
  it('n’existent que sur un site https propre et pour un nom du catalogue', () => {
    expect(bannerImage('https://exemple.test', 'depart')).toEqual({ url: 'https://exemple.test/scenes/discord-depart.webp' });
    expect(bannerImage('https://exemple.test/clan/', 'niveau')).toEqual({ url: 'https://exemple.test/clan/scenes/discord-niveau.webp' });
    expect(bannerImage('http://exemple.test', 'depart')).toBeNull();
    expect(bannerImage('https://u:p@exemple.test', 'depart')).toBeNull();
    expect(bannerImage('https://exemple.test?x=1', 'depart')).toBeNull();
    expect(bannerImage('https://exemple.test#a', 'depart')).toBeNull();
    expect(bannerImage(null, 'depart')).toBeNull();
    expect(bannerImage('https://exemple.test', '../icons/x' as never)).toBeNull();
  });
  it('chaque bannière annoncée existe réellement dans les scènes publiques', () => {
    for (const name of DISCORD_BANNERS) {
      // Le fichier visé est celui de l'URL réellement construite (préfixe `disc-` pour les bannières de la phase 13.7, `discord-` pour les six historiques).
      const file = new URL(bannerImage('https://exemple.test', name)!.url).pathname.split('/').pop()!;
      expect(() => readFileSync(join(ROOT, 'apps/web/public/scenes', file)), name).not.toThrow();
    }
  });
  it('un site en http laisse départ et opération strictement sans image', () => {
    const base = {
      id: 'cdemo000000000000000000a',
      startsAt: new Date('2027-01-17T20:00:00.000Z'),
      serverName: null,
      region: 'EU' as const,
      message: 'x',
      organizerName: 'Léa',
      phase: 'upcoming' as const,
      counts: { present: 0, maybe: 0, absent: 0 },
      siteName: 'ROB RUN',
      primaryColor: '#c0392b',
      mentionRoleId: null,
      firstPublication: false,
    };
    const http = buildWipeMessage({ ...base, siteUrl: 'http://exemple.test' });
    const https = buildWipeMessage({ ...base, siteUrl: 'https://exemple.test' });
    expect((http.embeds[0] as { image?: unknown }).image).toBeUndefined();
    expect((https.embeds[0] as { image?: { url: string } }).image?.url).toBe('https://exemple.test/scenes/discord-depart.webp');
  });
});
