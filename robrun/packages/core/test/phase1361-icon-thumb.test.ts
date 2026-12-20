import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTOMATION_GROUP_ICON, MESSAGE_ICON, buildDiscordAnnouncement, iconThumbnail } from '../src';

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
