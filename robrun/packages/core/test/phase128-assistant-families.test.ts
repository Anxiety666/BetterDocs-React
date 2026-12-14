import { describe, expect, it } from 'vitest';
import { extractPlayers, splitCompare, parseQuestion } from '../src/assistant/parse';
import { familiarize } from '../src/assistant/engine';
import { guardQuestion } from '../src/assistant/guard';
import { TRACKS } from '../src/academy/tracks';
import { getAutomation } from '../src/automation/constants';

describe('ZOBIUM INTELLIGENCE — familles d’erreurs corrigées (phase 12.8)', () => {
  it('comparaison « différence entre X et Y » (accents ignorés)', () => {
    expect(splitCompare('Quelle est la différence entre Royal E et Royal J ?')).toEqual(['Royal E', 'Royal J']);
    expect(splitCompare('Quelle différence entre la banque et le Grand Hôtel ?')).toHaveLength(2);
  });
  it('nombre de joueurs dans une phrase', () => {
    expect(extractPlayers('Je joue à 2')).toBe(2);
    expect(extractPlayers('on joue à 3 ce soir')).toBe(3);
  });
  it('langage familier ramené à la forme courante', () => {
    expect(familiarize('quel gun pr commencer')).toBe('quel arme pour commencer');
    expect(familiarize('les keufs me poursuivent')).toContain('police');
    expect(familiarize('gilet pare-balles')).toBe('gilet');
  });
  it('blanchiment prime sur « argent »', () => {
    expect(parseQuestion('blanchiment d argent').intent).toBe('GUIDE');
  });
  it('gardes : emplacement exact, direct, données du clan', () => {
    expect(guardQuestion('Où se trouve exactement la pharmacie sur la carte ?')).toBe('UNPUBLISHED');
    expect(guardQuestion('Combien de joueurs ont le jeu sur Steam en ce moment ?')).toBe('OUT_OF_SCOPE');
    expect(guardQuestion('Combien gagne mon clan par semaine ?')).toBe('PRIVATE');
    expect(guardQuestion('Où trouver la pharmacie ?')).toBeNull();
    // Famille « détail secret ou hors jeu » : jamais de réponse inventée.
    expect(guardQuestion('Quel est le code du coffre de la banque ?')).toBe('UNPUBLISHED');
    expect(guardQuestion('Quel est le meilleur pizza de Looty Bay ?')).toBe('OUT_OF_SCOPE');
    expect(guardQuestion('Quel code faut-il pour ouvrir la porte du coffre-fort ?')).toBeNull();
  });
});

describe('ZOBIUM ACADEMY — fiche pédagogique par parcours (phase 12.8)', () => {
  it('chaque parcours a objectif, programme, exemple, exercice et un enchaînement cohérent', () => {
    const ids = TRACKS.map((t) => t.id);
    for (const t of TRACKS) {
      expect(t.guide.objective.length).toBeGreaterThan(20);
      expect(t.guide.learn.length).toBeGreaterThanOrEqual(3);
      expect(t.guide.example.length).toBeGreaterThan(10);
      expect(t.guide.exercise.length).toBeGreaterThan(10);
      if (t.guide.next) expect(ids.indexOf(t.guide.next)).toBe(ids.indexOf(t.id) + 1);
    }
    expect(TRACKS.at(-1)?.guide.next).toBeNull();
  });
});

describe('Profils recommandés des seuils (phase 12.8)', () => {
  it.each(['finance_alerts', 'tech_finance_failures'])('%s : profils valides, dans les bornes des paramètres', (automationKey) => {
    const def = getAutomation(automationKey)!;
    expect(def.profiles?.length).toBeGreaterThanOrEqual(3);
    for (const pr of def.profiles ?? []) {
      expect(pr.hint.length).toBeGreaterThan(20);
      for (const [name, v] of Object.entries(pr.params)) {
        const spec = def.params.find((p) => p.name === name);
        expect(spec, `${automationKey}/${pr.id}/${name}`).toBeDefined();
        if (spec?.type === 'int' && typeof v === 'number') {
          expect(v).toBeGreaterThanOrEqual(spec.min ?? 0);
          expect(v).toBeLessThanOrEqual(spec.max ?? Infinity);
        }
      }
    }
  });
  it('le seuil d’échecs par défaut ignore une panne passagère', () => {
    expect(getAutomation('tech_finance_failures')!.params.find((p) => p.name === 'threshold')?.default).toBe(3);
  });
});
