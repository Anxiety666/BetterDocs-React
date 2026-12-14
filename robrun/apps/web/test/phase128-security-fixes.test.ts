import { describe, expect, it } from 'vitest';
import { renderReminderText, renderTemplate } from '@robrun/core';
import { plain } from '../../bot/src/commands/embeds';

/** PHASE 12.8 — correctifs issus de la revue de sécurité (rendus de texte : aucun effet de bord, aucune mention, aucun lien masqué). */
describe('phase 12.8 — rendus de texte durcis', () => {
  it("rappel : un pseudo contenant des motifs de remplacement ($& $' $`) n’insère rien d’autre que le pseudo", () => {
    const text = renderReminderText('Salut {pseudo}, bienvenue. Fin.', "a$&b$'c$`d");
    expect(text).not.toContain('{pseudo}');
    expect(text).not.toContain('bienvenue. Fin.a'); // pas d'inclusion du reste du texte
    expect(text.match(/bienvenue/g)).toHaveLength(1);
  });

  it('rappel : caractères bidirectionnels, mentions et balisage retirés du pseudo', () => {
    const t = renderReminderText('Salut {pseudo}', '‮evil@everyone<@123>');
    expect(t).not.toMatch(/‮|<@|@everyone/);
  });

  it('message automatique : un lien masqué [texte](adresse) est neutralisé (crochets échappés)', () => {
    const out = renderTemplate('Voir [ici](https://exemple.invalid)', {});
    expect(out).toContain('\\[ici\\]');
    expect(out).not.toMatch(/(?<!\\)\[ici(?<!\\)\]\(/);
  });

  it('bot : plain() retire les caractères bidirectionnels et échappe < et les liens masqués', () => {
    const t = plain('‮foo <@1> [x](http://a.b)');
    expect(t).not.toMatch(/‮/);
    expect(t).toContain('\\<');
    expect(t).toContain('\\[');
  });
});
