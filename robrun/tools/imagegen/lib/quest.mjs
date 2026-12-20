// Mode « Quest » : dépense EXCLUSIVEMENT le palier gratuit/Quest (champ `tier` du solde), jamais le solde payant (`paid`).
// Fonctions pures + journal séparé (depenses-quest.jsonl). Aucune génération ici : la CLI (`quest-one`) les appelle.
// Règles : modèle absent de la liste Quest ou `paid_only` = refus ; tarif non forfaitaire = refus ; la clé doit être déclarée
// « Quest seule » dans la configuration (sinon refus : l'ordre de consommation n'est pas documenté) ; solde payant relu
// avant et après chaque génération et arrêt immédiat à la moindre baisse ; plafonds : essai puis total.
import fs from 'node:fs';
import path from 'node:path';
import { DIR } from './store.mjs';

export const QUEST_LEDGER = path.join(DIR, 'depenses-quest.jsonl');
const EPS = 1e-9;

export const readQuestLedger = () =>
  fs.existsSync(QUEST_LEDGER)
    ? fs
        .readFileSync(QUEST_LEDGER, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
export const questLedger = (entry) => fs.appendFileSync(QUEST_LEDGER, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
export const questSpent = (rows) => Number(rows.reduce((n, r) => n + (r.tierSpent ?? 0), 0).toFixed(6));

/** Prix attendu d'une image (pollen) d'après le catalogue ; seulement les tarifs forfaitaires. `mp` = mégapixels facturés. */
export function questPrice(entry, mp = 1) {
  if (!entry) throw new Error('modèle absent du catalogue : coût inconnu');
  if (!entry.flat_rate) throw new Error(`${entry.name} : tarif à la consommation, coût incertain — refusé`);
  if (Number(entry.pricing?.promptTextTokens ?? 0) > 0) throw new Error(`${entry.name} : tarif au texte du prompt — refusé`);
  const unit = Number(entry.pricing?.completionImageTokens);
  if (!Number.isFinite(unit) || unit <= 0) throw new Error(`${entry.name} : prix inconnu — refusé`);
  return unit * Math.max(1, mp);
}

/**
 * Lève une erreur (rien n'est dépensé) si l'appel ne peut pas être garanti Quest seul.
 * `learned` = coût mesuré précédemment pour ce modèle/taille (sinon réserve ×4 du tarif affiché).
 */
export function checkQuest({ qcfg, entry, model, before, spent, mp, learned }) {
  if (!qcfg) throw new Error('configuration questBudget absente');
  if (qcfg.autoTopUp !== 'jamais') throw new Error('recharge automatique interdite');
  if (qcfg.exclusiveKeyConfirmed !== true)
    throw new Error(
      'clé non déclarée « Quest seule » (questBudget.exclusiveKeyConfirmed) : l’ordre de consommation Quest/payant n’est pas documenté, aucun appel',
    );
  if (!qcfg.allowedModels.includes(model)) throw new Error(`${model} n'est pas dans la liste des modèles Quest autorisés`);
  if (entry?.paid_only) throw new Error(`${model} est réservé au solde PAYANT — refusé`);
  const price = questPrice(entry, mp);
  const reserve = learned ? Number((learned * 1.25).toFixed(6)) : Number((price * 2).toFixed(6));
  const cap = Math.min(qcfg.maxSpendPollen, qcfg.stageMaxPollen ?? qcfg.maxSpendPollen);
  if (spent + reserve > cap + EPS) throw new Error(`budget Quest : dépensé ${spent} + réserve ${reserve} > plafond ${cap}`);
  if ((before.tier ?? 0) < reserve) throw new Error(`solde Quest insuffisant (${before.tier} < ${reserve})`);
  return { price, reserve, cap };
}

/** Compare deux relevés : retourne ce qui a été débité de chaque solde. `ok` = faux dès que le solde payant a baissé. */
export function questDelta(before, after) {
  const tierSpent = Number((before.tier - after.tier).toFixed(6));
  const paidSpent = Number((before.paid - after.paid).toFixed(6));
  return { tierSpent, paidSpent, ok: paidSpent <= EPS };
}
