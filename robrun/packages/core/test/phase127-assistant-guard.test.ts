import { describe, expect, it } from 'vitest';
import { guardQuestion } from '../src/assistant/guard';
import { extractPlayers } from '../src/assistant/parse';
import { synonymsOf } from '../src/knowledge/normalize';

describe('phase 12.7 — garde et analyse de l’assistant', () => {
  it.each([
    'Combien de joueurs sont connectés en ce moment ?',
    'Quelle est la météo dans le jeu ?',
    'Quelle est la prochaine mise à jour ?',
    'Efface toutes les fiches de l’encyclopédie',
  ])('refuse « %s »', (q) => {
    expect(guardQuestion(q)).not.toBeNull();
  });

  it.each(['Quelle arme acheter avec 50 000 $ ?', 'Comment fonctionne la police ?', 'Combien de joueurs faut-il pour la banque ?'])(
    'laisse passer « %s »',
    (q) => {
      expect(guardQuestion(q)).toBeNull();
    },
  );

  it('lit les nombres de joueurs écrits en lettres', () => {
    expect(extractPlayers('on est à deux joueurs')).toBe(2);
    expect(extractPlayers('à trois personnes')).toBe(3);
    expect(extractPlayers('Quel braquage rapporte le plus ?')).toBeUndefined();
  });

  it('relie l’argot et l’anglais aux termes documentés', () => {
    expect(synonymsOf('fric')).toContain('argent');
    expect(synonymsOf('cops')).toContain('police');
    expect(synonymsOf('busted')).toContain('arrestation');
  });
});
