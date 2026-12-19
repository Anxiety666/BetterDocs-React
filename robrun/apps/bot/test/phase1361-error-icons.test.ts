import { describe, expect, it } from 'vitest';
import { errorIconId, withErrorIcons } from '../src/commands/design';
import { errorEmbed, reply, warningEmbed } from '../src/commands/embeds';

describe('icônes d’erreur Discord (13.6.1)', () => {
  it('choisit l’icône selon le contenu', () => {
    expect(errorIconId('⛔ Action impossible', 'Vous n’avez pas la permission')).toBe('erreur-verrou');
    expect(errorIconId('⛔ Introuvable', 'Fiche introuvable')).toBe('erreur-introuvable');
    expect(errorIconId('⛔ Oups', 'Une erreur est survenue')).toBe('erreur-serveur');
    expect(errorIconId('⚠️ Attention', 'x')).toBeNull();
  });
  it('n’ajoute la vignette que sur un site https et ne touche ni aux avertissements ni au reste', () => {
    const p = reply([errorEmbed('Erreur réseau'), warningEmbed('Prudence', 'Note')]);
    expect(withErrorIcons(p, 'http://localhost:3000')).toEqual(p);
    expect(withErrorIcons(p, null)).toEqual(p);
    const r = withErrorIcons(p, 'https://exemple.test');
    expect(r.embeds[0]?.thumbnail?.url).toBe('https://exemple.test/icons/erreur-serveur-96.webp');
    expect(r.embeds[1]).toEqual(p.embeds[1]);
    expect(r.allowedMentions).toEqual({ parse: [] });
  });
});
