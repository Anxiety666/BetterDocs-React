import { describe, expect, it } from 'vitest';
import { journeySteps, type JourneyInput } from '../src/lib/autopilot-journey';

const base: JourneyInput = {
  botConnected: true,
  openIssues: 0,
  analysed: false,
  everAnalysed: false,
  automationsInPlan: 0,
  planValidated: false,
  installed: false,
  suspended: false,
  watchEnabled: false,
  verified: false,
};
const status = (i: Partial<JourneyInput>) =>
  journeySteps({ ...base, ...i })
    .map((s) => `${s.n}:${s.status}`)
    .join(' ');

describe('parcours guidé SMART AUTOPILOT', () => {
  it('huit étapes, dans l’ordre demandé', () => {
    expect(journeySteps(base).map((s) => s.title)).toEqual([
      'Diagnostic',
      'Analyse du serveur',
      'Recommandations',
      'Aperçu des salons et publications',
      'Validation du plan',
      'Installation',
      'Vérification du fonctionnement',
      'Surveillance permanente',
    ]);
  });
  it('au départ, l’analyse est l’étape à faire ; le bot hors ligne n’est qu’un avertissement', () => {
    expect(status({})).toBe('1:done 2:current 3:todo 4:todo 5:todo 6:todo 7:todo 8:todo');
    expect(status({ botConnected: false })).toBe('1:warn 2:current 3:todo 4:todo 5:todo 6:todo 7:todo 8:todo');
  });
  it('après l’analyse : recommandations et aperçu faits, validation à faire', () => {
    expect(status({ analysed: true, automationsInPlan: 39 })).toBe('1:done 2:done 3:done 4:done 5:current 6:todo 7:todo 8:todo');
  });
  it('une ancienne analyse sans plan affiché : l’analyse est à relancer (rien d’affiché à relire)', () => {
    expect(status({ everAnalysed: true })).toBe('1:done 2:current 3:todo 4:todo 5:todo 6:todo 7:todo 8:todo');
  });
  it('plan validé : l’installation devient l’étape courante ; après installation : vérification', () => {
    expect(status({ analysed: true, planValidated: true })).toBe('1:done 2:done 3:done 4:done 5:done 6:current 7:todo 8:todo');
    expect(status({ everAnalysed: true, installed: true })).toBe('1:done 2:done 3:done 4:done 5:done 6:done 7:current 8:todo');
  });
  it('vérification à problème = étape courante signalée ; surveillance suspendue = pas terminée', () => {
    expect(journeySteps({ ...base, installed: true, everAnalysed: true, openIssues: 2 })[6]!.hint).toContain('2 point');
    expect(status({ installed: true, everAnalysed: true, verified: true, watchEnabled: true, suspended: true, analysed: true })).toContain(
      '8:current',
    );
    expect(status({ installed: true, everAnalysed: true, verified: true, watchEnabled: true, analysed: true })).toBe(
      '1:done 2:done 3:done 4:done 5:done 6:done 7:done 8:done',
    );
  });
});
