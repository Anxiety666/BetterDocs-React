// Mode « Quest » : dépense EXCLUSIVEMENT le palier gratuit/Quest (champ `tier` du solde), jamais le solde payant (`paid`).
// Fonctions pures + journal séparé (depenses-quest.jsonl). Aucune génération ici : la CLI (`quest-one`) les appelle.
// Règles : modèle absent de la liste Quest ou `paid_only` = refus ; tarif non forfaitaire = refus ; la clé injectée par le proxy doit être
// vérifiée « Quest seulement » en direct (/account/key, jamais affichée) ; solde payant relu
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
export function checkQuest({ qcfg, keyInfo, entry, model, before, spent, stageSpent, mp, learned }) {
  if (!qcfg) throw new Error('configuration questBudget absente');
  if (qcfg.autoTopUp !== 'jamais') throw new Error('recharge automatique interdite');
  if (!keyInfo?.valid || keyInfo.questPollenOnly !== true)
    throw new Error('la clé injectée n’est pas vérifiée « Quest seulement » (GET /account/key : questPollenOnly) — aucun appel');
  if (!qcfg.allowedModels.includes(model)) throw new Error(`${model} n'est pas dans la liste des modèles Quest autorisés`);
  if (entry?.paid_only) throw new Error(`${model} est réservé au solde PAYANT — refusé`);
  const price = questPrice(entry, mp);
  const reserve = learned ? Number((learned * 1.25).toFixed(6)) : Number((price * 2).toFixed(6));
  const cap = Math.min(qcfg.maxSpendPollen, qcfg.stageMaxPollen ?? qcfg.maxSpendPollen);
  // Plafond total (cumul de toutes les étapes) PUIS plafond de l'étape courante (dépense de l'étape seulement si `stageSpent` est fourni).
  if (spent + reserve > qcfg.maxSpendPollen + EPS)
    throw new Error(`budget Quest : dépensé ${spent} + réserve ${reserve} > plafond total ${qcfg.maxSpendPollen}`);
  const stageUsed = stageSpent ?? spent;
  if (stageUsed + reserve > (qcfg.stageMaxPollen ?? qcfg.maxSpendPollen) + EPS)
    throw new Error(`budget Quest : dépensé ${stageUsed} + réserve ${reserve} > plafond ${cap}`);
  if ((before.tier ?? 0) < reserve) throw new Error(`solde Quest insuffisant (${before.tier} < ${reserve})`);
  return { price, reserve, cap };
}

/** Compare deux relevés : retourne ce qui a été débité de chaque solde. `ok` = faux dès que le solde payant a baissé. */
export function questDelta(before, after) {
  const tierSpent = Number((before.tier - after.tier).toFixed(6));
  const paidSpent = Number((before.paid - after.paid).toFixed(6));
  return { tierSpent, paidSpent, ok: paidSpent <= EPS };
}

/**
 * Réconciliation du journal : chaîne des soldes continue, aucun doublon (même horodatage + même solde avant), somme = baisse du solde Quest,
 * solde payant constant. Retourne des constats lisibles ; `ok` = aucun écart.
 */
export function reconcileQuest(rows, live) {
  const issues = [];
  const seen = new Set();
  rows.forEach((r, i) => {
    const key = `${r.at}|${r.tierBefore}`;
    if (seen.has(key)) issues.push(`doublon ligne ${i + 1} (${r.at})`);
    seen.add(key);
    if (i > 0 && Math.abs(r.tierBefore - rows[i - 1].tierAfter) > 1e-6)
      issues.push(`rupture de chaîne ligne ${i + 1} : solde avant ${r.tierBefore} ≠ solde après précédent ${rows[i - 1].tierAfter}`);
    if (Math.abs(r.tierBefore - r.tierAfter - (r.tierSpent ?? 0)) > 1e-6)
      issues.push(`ligne ${i + 1} : tierSpent incohérent avec les soldes`);
    if ((r.paidSpent ?? 0) > 1e-9) issues.push(`ligne ${i + 1} : solde PAYANT débité (${r.paidSpent})`);
  });
  const spent = questSpent(rows);
  const billed = rows.filter((r) => (r.tierSpent ?? 0) > 0).length;
  const failed = rows.length - billed;
  const first = rows[0];
  const drop = first && live ? Number((first.tierBefore - live.tier).toFixed(6)) : null;
  if (live && first && Math.abs(drop - spent) > 1e-6) issues.push(`écart avec le solde réel : journal ${spent} ≠ baisse constatée ${drop}`);
  if (live && first && Math.abs(first.paidBefore - live.paid) > 1e-9)
    issues.push(`solde payant modifié : ${first.paidBefore} → ${live.paid}`);
  const byModel = {};
  for (const r of rows) byModel[r.model] = Number(((byModel[r.model] ?? 0) + (r.tierSpent ?? 0)).toFixed(6));
  return { ok: issues.length === 0, issues, rows: rows.length, billed, failed, spent, drop, byModel };
}
