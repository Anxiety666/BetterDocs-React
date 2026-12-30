import { describe, expect, it } from 'vitest';
import { glance, type JourneyInput } from '@/lib/autopilot-journey';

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

/** PHASE 13.8 — « En clair » : six rubriques déduites du parcours, sans vocabulaire technique ni donnée en plus. */
describe('13.8 — autopilote en clair', () => {
  it('au départ : rien de fait, prochaine action = analyser, rien n’attend l’accord', () => {
    const g = glance(base);
    expect(g.done).toEqual(['Diagnostic']);
    expect(g.next?.title).toBe('Analyse du serveur');
    expect(g.needsApproval).toBeNull();
    expect(g.broken).toEqual([]);
    expect(g.recommends).toBeNull();
    expect(g.can).toMatch(/Jamais de suppression/);
  });

  it('plan analysé mais non validé : l’accord est demandé et rien n’est écrit', () => {
    const g = glance({ ...base, analysed: true, automationsInPlan: 12 });
    expect(g.recommends).toContain('12');
    expect(g.needsApproval).toMatch(/Rien n’est écrit/);
    expect(g.next?.title).toBe('Validation du plan');
  });

  it('plan validé : la prochaine étape est l’installation, soumise à demande', () => {
    const g = glance({ ...base, analysed: true, automationsInPlan: 12, planValidated: true });
    expect(g.next?.title).toBe('Installation');
    expect(g.needsApproval).toMatch(/seulement si vous le demandez/);
  });

  it('bot arrêté ou constats ouverts : listés dans « ne fonctionne pas »', () => {
    expect(glance({ ...base, botConnected: false }).broken.length).toBe(1);
    const installed = glance({ ...base, analysed: true, installed: true, planValidated: true, openIssues: 2 });
    expect(installed.broken.some((b) => b.includes('2 point(s)'))).toBe(true);
  });

  it('tout en place : aucune prochaine action', () => {
    const g = glance({ ...base, analysed: true, installed: true, planValidated: true, verified: true, watchEnabled: true });
    expect(g.next).toBeNull();
    expect(g.broken).toEqual([]);
  });
});
