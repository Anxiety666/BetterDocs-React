import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BRAND,
  createBrandCache,
  isDefaultBrand,
  rebrandMessageBody,
  rebrandPayload,
  rebrandText,
  validateSettingsPatch,
} from '../src';

const custom = { ...DEFAULT_BRAND, platformName: 'NOUVEAU', botName: 'Robo', assistantName: 'SAGE', footerText: 'NOUVEAU · jeu' };
const body = {
  content: 'Salut El Zobbot',
  embeds: [
    {
      title: 'El Zobbot — aide',
      description: 'ZOBIUM INTELLIGENCE répond',
      footer: { text: 'EL ZOBIUM · argent virtuel du jeu' },
      fields: [{ name: 'EL ZOBIUM', value: 'x' }],
    },
  ],
  allowed_mentions: { parse: [] as [], roles: [] },
};

describe('marque (phase 13.1)', () => {
  it('ne change rien avec la marque d’origine (même objet)', () => {
    expect(isDefaultBrand(DEFAULT_BRAND)).toBe(true);
    expect(rebrandMessageBody(body, DEFAULT_BRAND)).toBe(body);
    expect(rebrandText('EL ZOBIUM', DEFAULT_BRAND)).toBe('EL ZOBIUM');
  });
  it('remplace les noms sans casser le pied de page ni les autres champs', () => {
    const out = rebrandMessageBody(body, custom);
    expect(out.content).toBe('Salut Robo');
    const e = out.embeds[0] as { title: string; description: string; footer: { text: string }; fields: { name: string }[] };
    expect(e.title).toBe('Robo — aide');
    expect(e.description).toBe('SAGE répond');
    expect(e.footer.text).toBe('NOUVEAU · jeu');
    expect(e.fields[0]?.name).toBe('NOUVEAU');
    expect(out.allowed_mentions).toEqual(body.allowed_mentions);
    expect(body.embeds[0]?.title).toBe('El Zobbot — aide'); // original intact
  });
  it('conserve les repères de reprise après plantage (aucun doublon possible)', () => {
    for (const m of ['Notification n° ab12cd34', 'Automatisation n° ab12cd34', 'Rappel n° ab12cd34']) {
      expect(rebrandText(`${m} · EL ZOBIUM · argent virtuel du jeu`, custom)).toBe(`${m} · NOUVEAU · jeu`);
    }
  });
  it('gère une réponse sans embeds', () => {
    expect(rebrandPayload({ content: 'El Zobbot' }, custom)).toEqual({ content: 'Robo' });
  });
  it('le cache garde la dernière marque si la base échoue et reste synchrone', async () => {
    let fail = false;
    let t = 0;
    const cache = createBrandCache(() => (fail ? Promise.reject(new Error('down')) : Promise.resolve(custom)), { ttlMs: 10, now: () => t });
    expect(cache.get()).toEqual(DEFAULT_BRAND);
    await cache.refresh();
    t = 100;
    expect(cache.get()).toEqual(custom);
    fail = true;
    await cache.refresh();
    expect(cache.get()).toEqual(custom);
  });
  it('valide les réglages de marque (https obligatoire, longueurs, couleur)', () => {
    expect(validateSettingsPatch({ botName: 'Robo', communityUrl: 'https://discord.gg/abc', secondaryColor: '#112233' }).ok).toBe(true);
    expect(validateSettingsPatch({ communityUrl: 'http://x.fr' }).ok).toBe(false);
    expect(validateSettingsPatch({ helpUrl: 'https://user:pw@x.fr' }).ok).toBe(false);
    expect(validateSettingsPatch({ platformName: '' }).ok).toBe(false);
    expect(validateSettingsPatch({ botName: 'x'.repeat(41) }).ok).toBe(false);
    expect(validateSettingsPatch({ secondaryColor: 'rouge' }).ok).toBe(false);
    expect(validateSettingsPatch({ communityUrl: '' }).ok).toBe(true);
  });
});
