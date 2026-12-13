import { describe, expect, it } from 'vitest';
import { COMMANDS } from '@robrun/core';
import { helpEmbed, helpViewFromValue } from '../../bot/src/commands/embeds';
import { COMMAND_EXAMPLES, commandSheet, isStaffCommand } from '../../bot/src/commands/help-sheets';

/** PHASE 12.7 — fiches d'aide par commande : exemples, options, public (joueurs/staff), limites Discord. */
const entries = COMMANDS.map((spec) => ({ spec, available: true as const }));
const USER = '740000000000000501';
const flat = (p: { components: { components: unknown[] }[] }) =>
  p.components.flatMap((r) => r.components) as { type: number; label?: string; custom_id?: string; options?: { value: string }[] }[];

describe('/aide — fiche par commande', () => {
  it('chaque commande a au moins un exemple et une fiche complète (limites Discord respectées)', () => {
    for (const e of entries) {
      expect(COMMAND_EXAMPLES[e.spec.name], e.spec.name).toBeTruthy();
      const sheet = commandSheet(e);
      expect(sheet.fields.map((f) => f.name)).toEqual(
        expect.arrayContaining(['Pour qui', 'Comment l’utiliser', 'Exemples à copier', 'Bon à savoir']),
      );
      for (const f of sheet.fields) expect(f.value.length, `${e.spec.name}/${f.name}`).toBeLessThanOrEqual(1024);
    }
  });

  it('distingue les commandes joueurs et staff', () => {
    const by = (n: string) => entries.find((e) => e.spec.name === n)!;
    expect(isStaffCommand(by('profil'))).toBe(false);
    expect(isStaffCommand(by('question'))).toBe(false);
    expect(isStaffCommand(by('rapporte'))).toBe(true);
    expect(isStaffCommand(by('decaissement'))).toBe(true);
    expect(commandSheet(by('rapporte')).fields.find((f) => f.name === 'Pour qui')!.value).toContain('Staff');
    expect(commandSheet(by('rapporte')).fields.find((f) => f.name === 'Bon à savoir')!.value).toContain('confirmation');
  });

  it('la vue fiche s’ouvre depuis le menu, reste dans 5 rangées et propose un retour', () => {
    const view = helpViewFromValue('c:braquage');
    expect(view).toBe('c:braquage');
    const { embed, components } = helpEmbed(entries, 0, 'https://clan.example', { userId: USER, view });
    expect(embed.title).toContain('/braquage');
    expect(components.length).toBeLessThanOrEqual(5);
    const buttons = flat({ components });
    expect(buttons.some((b) => b.type === 3 && b.options?.some((o) => o.value === 'c:loot'))).toBe(true);
    expect(buttons.find((b) => b.label === 'Accueil')?.custom_id).toBe(`aide:${USER}:home`);
  });

  it('refuse une valeur de menu inattendue et masque une commande non disponible', () => {
    expect(helpViewFromValue('c:../../x')).toBe('home');
    const only = entries.filter((e) => e.spec.name === 'aide');
    const { embed } = helpEmbed(only, 0, null, { userId: USER, view: 'c:rapporte' });
    expect(embed.title).not.toContain('/rapporte');
  });

  it('les menus restent sous 25 options et la catégorie marque les commandes du staff', () => {
    const { embed, components } = helpEmbed(entries, 0, 'https://clan.example', { userId: USER, view: 0 });
    for (const m of flat({ components }).filter((b) => b.type === 3)) expect(m.options!.length).toBeLessThanOrEqual(25);
    const all = helpEmbed(entries, 0, null, { userId: USER, view: 'home' });
    expect(JSON.stringify(all.embed.fields)).toContain('🛡️');
    expect(embed.description).toBeTruthy();
  });
});
