// Mode Quest de l'atelier d'images : le solde payant ne doit jamais être touché. Fonctions pures, aucun réseau.
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const mod = path.resolve(import.meta.dirname, '../../../tools/imagegen/lib/quest.mjs');

interface Entry {
  name: string;
  paid_only?: boolean;
  flat_rate: boolean;
  pricing: Record<string, string>;
}
interface Api {
  checkQuest: (o: Record<string, unknown>) => { price: number; reserve: number; cap: number };
  questDelta: (
    b: { tier: number; paid: number },
    a: { tier: number; paid: number },
  ) => { tierSpent: number; paidSpent: number; ok: boolean };
}
const load = () => import(/* @vite-ignore */ mod) as Promise<Api>;

const flex: Entry = { name: 'm/flex', flat_rate: true, pricing: { completionImageTokens: '0.0375' } };
const qcfg = { maxSpendPollen: 0.8, stageMaxPollen: 0.15, autoTopUp: 'jamais', allowedModels: ['m/flex'] };
const key = { valid: true, questPollenOnly: true };
const before = { tier: 5, paid: 0.18 };

describe('atelier d’images : mode Quest', () => {
  it('refuse tout appel tant que la clé n’est pas vérifiée Quest seulement', async () => {
    const { checkQuest } = await load();
    expect(() =>
      checkQuest({ qcfg, keyInfo: { valid: true, questPollenOnly: false }, entry: flex, model: 'm/flex', before, spent: 0, mp: 1 }),
    ).toThrow(/Quest seulement/);
  });
  it('refuse un modèle payant, hors liste ou à tarif variable', async () => {
    const { checkQuest } = await load();
    const run =
      (entry: Entry, model = 'm/flex') =>
      () =>
        checkQuest({ qcfg, keyInfo: key, entry, model, before, spent: 0, mp: 1 });
    expect(run({ ...flex, paid_only: true })).toThrow(/PAYANT/);
    expect(run(flex, 'autre')).toThrow(/autorisés/);
    expect(run({ ...flex, flat_rate: false })).toThrow(/consommation/);
  });
  it('respecte le plafond d’étape et le solde Quest', async () => {
    const { checkQuest } = await load();
    expect(checkQuest({ qcfg, keyInfo: key, entry: flex, model: 'm/flex', before, spent: 0, mp: 1 }).reserve).toBeCloseTo(0.075);
    expect(() => checkQuest({ qcfg, keyInfo: key, entry: flex, model: 'm/flex', before, spent: 0.1, mp: 1 })).toThrow(/plafond/);
    expect(() =>
      checkQuest({ qcfg, keyInfo: key, entry: flex, model: 'm/flex', before: { tier: 0.01, paid: 1 }, spent: 0, mp: 1 }),
    ).toThrow(/insuffisant/);
  });
  it('détecte toute baisse du solde payant', async () => {
    const { questDelta } = await load();
    expect(questDelta(before, { tier: 4.96, paid: 0.18 })).toMatchObject({ tierSpent: 0.04, paidSpent: 0, ok: true });
    expect(questDelta(before, { tier: 5, paid: 0.17 }).ok).toBe(false);
  });
});
