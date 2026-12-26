import { describe, expect, it } from 'vitest';
import { specialtiesOf } from '@robrun/core/src/progression/service';
import { SPECIALTY_ICON, specialtyIcon } from '../src/lib/premium-art';
import manifest from '../src/lib/game-icons.manifest.json';

/** 13.7.3 — médaillons de spécialité vérifiés avec des profils FICTIFS (jamais de donnée réelle). */
const PROFILS: { nom: string; faits: Record<string, number>; attendu: string[] }[] = [
  {
    nom: 'Débutante (2 actes partout)',
    faits: { events_attended: 2, academy_modules: 2, academy_quiz_perfect: 2, departures_attended: 2 },
    attendu: [],
  },
  { nom: 'Opérateur (3 opérations)', faits: { events_attended: 3 }, attendu: ['Opérations'] },
  {
    nom: 'Élève assidu',
    faits: { academy_modules: 7, academy_quiz_perfect: 4, events_attended: 1 },
    attendu: ['Académie', 'Quiz sans faute'],
  },
  {
    nom: 'Polyvalent (4 familles)',
    faits: { events_attended: 9, academy_modules: 5, academy_quiz_perfect: 4, departures_attended: 3 },
    attendu: ['Opérations', 'Académie', 'Quiz sans faute'],
  },
  { nom: 'Voyageur', faits: { departures_attended: 6 }, attendu: ['Départs collectifs'] },
];

describe('13.7.3 — médaillons de spécialité', () => {
  for (const p of PROFILS)
    it(`${p.nom} : spécialités et médaillons`, () => {
      const sp = specialtiesOf(p.faits);
      expect(sp.map((s) => s.label)).toEqual(p.attendu);
      expect(sp.length).toBeLessThanOrEqual(3);
      for (const s of sp) {
        expect(s.count).toBeGreaterThanOrEqual(3);
        const icon = specialtyIcon(s.label);
        expect(icon).not.toBeNull();
        expect(manifest.available).toContain(icon);
      }
    });

  it('les quatre médaillons existent au manifeste', () => {
    for (const id of Object.values(SPECIALTY_ICON)) expect(manifest.available).toContain(id);
  });
});
