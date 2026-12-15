// Budget payant plafonné (Pollinations). Dépense cumulée = solde payant de DÉPART − solde payant ACTUEL (mesure réelle, pas une estimation).
// Rien n'est dépensé si : modèle hors liste autorisée, tarif non forfaitaire ou inconnu, dépense + prix + marge > plafond.
import fs from 'node:fs';
import path from 'node:path';
import { DIR } from './store.mjs';

const STATE = path.join(DIR, 'budget.json');
export const LEDGER = path.join(DIR, 'depenses.jsonl');

export const readState = () => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : null);
export function initState(paidNow, cfg) {
  const s = readState();
  if (s) return s;
  const n = { startPaid: paidNow, startedAt: new Date().toISOString(), maxSpendPollen: cfg.maxSpendPollen, authorizedBy: cfg.authorizedBy };
  fs.writeFileSync(STATE, `${JSON.stringify(n, null, 2)}\n`);
  return n;
}
export const spentSoFar = (state, paidNow) => Number((state.startPaid - paidNow).toFixed(6));

/** Lève une erreur (rien n'est dépensé) si l'appel n'est pas couvert par le budget autorisé. */
export function checkBudget({ cfg, model, entry, paidNow }) {
  if (cfg.autoTopUp !== 'jamais') throw new Error('configuration budget invalide : recharge automatique interdite');
  if (!cfg.allowedModels.includes(model)) throw new Error(`${model} n'est pas dans la liste de modèles autorisés par le budget`);
  if (!entry) throw new Error(`${model} absent du catalogue : coût inconnu`);
  if (!entry.flat_rate) throw new Error(`${model} : tarif à la consommation, coût incertain — arrêt`);
  const price = Number(entry.pricing?.completionImageTokens);
  if (!Number.isFinite(price) || price <= 0) throw new Error(`${model} : prix inconnu — arrêt`);
  if (Number(entry.pricing?.promptTextTokens ?? 0) > 0) throw new Error(`${model} : tarif au texte du prompt, coût incertain — arrêt`);
  const state = initState(paidNow, cfg);
  const spent = spentSoFar(state, paidNow);
  const cap = cfg.maxSpendPollen - cfg.safetyMarginPollen;
  // Coût réservé : mesuré (×1,25) si le modèle a déjà été facturé, sinon pire cas ×4 du tarif affiché (le catalogue a déjà été sous-estimé ×3).
  const learned = state.costs?.[model];
  const reserve = learned ? Number((learned * 1.25).toFixed(6)) : Number((price * 4).toFixed(6));
  if (spent + reserve > cap)
    throw new Error(
      `budget : dépensé ${spent} + réserve ${reserve} > plafond effectif ${cap} (${cfg.maxSpendPollen} − marge ${cfg.safetyMarginPollen}) — arrêt`,
    );
  if (paidNow < reserve) throw new Error(`solde payant insuffisant (${paidNow} < ${reserve})`);
  return { price: learned ?? price, reserve, learned: Boolean(learned), spent, cap, state };
}

export function ledger(entry) {
  fs.appendFileSync(LEDGER, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}
export const readLedger = () =>
  fs.existsSync(LEDGER)
    ? fs
        .readFileSync(LEDGER, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

/** Mémorise le coût réellement facturé d'un modèle (utilisé pour les appels suivants). */
export function learnCost(model, measured) {
  const st = readState();
  st.costs = { ...(st.costs ?? {}), [model]: measured };
  fs.writeFileSync(STATE, `${JSON.stringify(st, null, 2)}\n`);
}
