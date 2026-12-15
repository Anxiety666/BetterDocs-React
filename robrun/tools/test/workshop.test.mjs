import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  CRITERIA,
  chooseModel,
  compareJobs,
  composePrompt,
  estimatePlan,
  expectedCost,
  isAllowedModel,
  renderProvenance,
  scoreReview,
} from '../imagegen/lib/workshop.mjs';

const uni = JSON.parse(fs.readFileSync(new URL('../imagegen/universes.json', import.meta.url), 'utf8'));

test('le prompt composé contient sujet, style commun et addendum négatif, sans texte lisible', () => {
  const p = composePrompt(uni, 'wiki');
  assert.match(p, /archive room/);
  assert.match(p, /no readable writing/);
  assert.match(p, /no hologram/);
  assert.throws(() => composePrompt(uni, 'inconnu'));
  assert.match(composePrompt(uni, 'departure', { embed: true }), /tail lamps/);
});

test('choix du modèle : explicite > repli modération > préféré > défaut', () => {
  assert.equal(chooseModel(uni, 'wiki'), 'black-forest-labs/flux.2-pro');
  assert.equal(chooseModel(uni, 'strategy'), 'bytedance/seedream-5.0-pro');
  assert.equal(chooseModel(uni, 'wiki', { moderationFallback: true }), 'bytedance/seedream-5.0-pro');
  assert.equal(chooseModel(uni, 'wiki', { model: 'autre/modele' }), 'autre/modele');
});

test('un autre modèle exige une autorisation explicite dans l’état', () => {
  const cfg = { allowedModels: ['a'] };
  assert.equal(isAllowedModel(cfg, null, 'b'), false);
  assert.equal(isAllowedModel(cfg, { extraModels: ['b'] }, 'b'), true);
});

test('coût attendu : mesuré (×1,25) sinon catalogue (×4, incertain)', () => {
  assert.deepEqual(expectedCost({ costs: { m: 0.04 } }, 'm'), { price: 0.04, reserve: 0.05, known: true });
  assert.deepEqual(expectedCost({ costs: {}, catalogPrice: 0.01 }, 'x'), { price: 0.01, reserve: 0.04, known: false });
  assert.equal(expectedCost({ costs: {} }, 'x').price, null);
});

test('plan : somme, restes et respect du plafond', () => {
  const p = estimatePlan(uni, { costs: { 'black-forest-labs/flux.2-pro': 0.03375 }, attempts: 2, spent: 0.43, cap: 0.85, maxSpend: 1 });
  assert.equal(p.rows.length, 8);
  assert.equal(p.total, Number((8 * 2 * 0.03375).toFixed(5)));
  assert.equal(p.fitsCap, false); // 0,43 + 0,54 dépasse le plafond effectif 0,85
  assert.equal(p.fitsUserMax, true);
  const big = estimatePlan(uni, { costs: {}, attempts: 10, include: ['planned', 'embeds'], spent: 0.43 });
  assert.equal(big.fitsUserMax, false);
});

test('comparaison : un job par modèle, même graine et même prompt', () => {
  const jobs = compareJobs({ seed: 7, prompt: 'p' }, ['a', 'b']);
  assert.deepEqual(
    jobs.map((j) => [j.model, j.seed, j.prompt]),
    [
      ['a', 7, 'p'],
      ['b', 7, 'p'],
    ],
  );
});

test('évaluation visuelle : critères connus, 0 à 5', () => {
  assert.equal(scoreReview({ photoréalisme: 4, cinéma: 5 }).mean, 4.5);
  assert.throws(() => scoreReview({ inconnu: 3 }));
  assert.throws(() => scoreReview({ cinéma: 9 }));
  assert.ok(CRITERIA.length === 8);
});

test('registre de provenance : licence à confirmer par défaut, image retenue signalée', () => {
  const md = renderProvenance(
    [{ id: 'j1', scene: 'login', status: 'selected', model: 'm', seed: 1, width: 1536, height: 1024, cost: { paidSpent: 0.03 } }],
    { selected: { login: 'j1' } },
  );
  assert.match(md, /\*\*retenue\*\*/);
  assert.match(md, /à confirmer/);
});
