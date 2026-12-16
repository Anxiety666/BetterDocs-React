// Lots de génération : garde-fou contre toute relance involontaire (incident j018, phase 12.9.4).
// Règles : une tâche ne s'exécute que si elle appartient à un lot EXPLICITEMENT sélectionné (`run --batch=<id>`),
// approuvé, et dans la limite du budget PROPRE à ce lot. Les tâches anciennes, refusées, échouées, suspendues ou
// annulées restent inactives. Une requête refusée est considérée comme potentiellement facturable : le solde réel
// est relu après chaque appel (réussi ou non) et un solde illisible arrête tout.

/** États qu'une tâche peut quitter pour être exécutée. Tout autre état est inactif. */
export const RUNNABLE_STATUSES = ['pending'];
/** États terminaux ou suspendus : jamais relancés sans une nouvelle tâche explicitement ajoutée à un lot. */
export const INACTIVE_STATUSES = ['rejected', 'refused', 'failed', 'blocked', 'cancelled', 'inactive', 'generated', 'selected', 'waiting'];

const round = (n) => Number(Number(n).toFixed(6));

export function ensureBatches(q) {
  q.batches ??= {};
  return q.batches;
}

export const nextBatchId = (q) => `b${String(Object.keys(ensureBatches(q)).length + 1).padStart(3, '0')}`;

/** Quarantaine UNIQUE des tâches antérieures aux lots (marqueur `guardVersion`) : elles ne seront jamais exécutées par `run`. */
export function quarantineLegacy(q) {
  if (q.guardVersion >= 2) return 0;
  let n = 0;
  for (const j of q.jobs) {
    if (!j.batchId && ['pending', 'waiting', 'blocked'].includes(j.status)) {
      j.legacyStatus = j.status;
      j.status = 'inactive';
      j.note = `${j.note ? `${j.note} ` : ''}[inactive : tâche antérieure aux lots, jamais relancée automatiquement]`.trim();
      n += 1;
    }
  }
  q.guardVersion = 2;
  return n + 1; // +1 : le marqueur doit être sauvegardé
}

export function createBatch(q, { label, maxSpendPollen, jobIds = [] }) {
  const batches = ensureBatches(q);
  const max = Number(maxSpendPollen);
  if (!label || String(label).trim().length < 3) throw new Error('lot : un libellé (≥ 3 caractères) est requis');
  if (!Number.isFinite(max) || max <= 0) throw new Error('lot : un budget positif est requis');
  const id = nextBatchId(q);
  const batch = {
    id,
    label: String(label).trim(),
    maxSpendPollen: round(max),
    spentPollen: 0,
    status: 'approved',
    jobIds: [],
    createdAt: new Date().toISOString(),
  };
  batches[id] = batch;
  for (const jid of jobIds) addJobToBatch(q, id, jid);
  return batch;
}

export function addJobToBatch(q, batchId, jobId) {
  const batch = ensureBatches(q)[batchId];
  if (!batch) throw new Error(`lot inconnu : ${batchId}`);
  if (batch.status !== 'approved') throw new Error(`lot ${batchId} : fermé`);
  const job = q.jobs.find((j) => j.id === jobId);
  if (!job) throw new Error(`tâche inconnue : ${jobId}`);
  if (job.batchId && job.batchId !== batchId) throw new Error(`${jobId} appartient déjà au lot ${job.batchId}`);
  // Seule une tâche NOUVELLE (en attente) peut rejoindre un lot ; une tâche ancienne, refusée, échouée ou suspendue reste inactive.
  if (job.status !== 'pending')
    throw new Error(
      `${jobId} : état « ${job.status} » — inactive ; créer une nouvelle tâche (« retry --job=${jobId} ») au lieu de la réactiver`,
    );
  job.batchId = batchId;
  if (!batch.jobIds.includes(jobId)) batch.jobIds.push(jobId);
  return job;
}

/** Les SEULES tâches exécutables : celles du lot sélectionné, en attente, lot approuvé. */
export function selectRunnable(q, batchId) {
  const batch = ensureBatches(q)[batchId];
  if (!batchId) throw new Error("--batch=<id> est obligatoire : aucune tâche ne s'exécute sans lot sélectionné");
  if (!batch) throw new Error(`lot inconnu : ${batchId}`);
  if (batch.status !== 'approved') throw new Error(`lot ${batchId} fermé`);
  return q.jobs.filter((j) => j.batchId === batchId && RUNNABLE_STATUSES.includes(j.status));
}

/** Refuse si le coût réservé dépasse le budget PROPRE au lot. */
export function checkBatchBudget(batch, reserve) {
  const spent = round(batch.spentPollen ?? 0);
  if (spent + Number(reserve) > batch.maxSpendPollen)
    throw new Error(`lot ${batch.id} : dépensé ${spent} + réserve ${reserve} > budget du lot ${batch.maxSpendPollen} — arrêt`);
  return { spent, remaining: round(batch.maxSpendPollen - spent) };
}

export function recordBatchSpend(batch, delta) {
  batch.spentPollen = round((batch.spentPollen ?? 0) + Math.max(0, Number(delta) || 0));
  return batch.spentPollen;
}

/** Classe un échec. Toute requête refusée ou en erreur après envoi est « potentiellement facturable ». */
export function classifyFailure(err) {
  const msg = String(err?.message ?? err ?? '');
  const moderation = /\b422\b/.test(msg) || /content[ _]?moderation|content_policy|refusal/i.test(msg);
  return { moderation, potentiallyBillable: true, retryable: false };
}

/** Un solde illisible ou en baisse après un échec impose l'arrêt. */
export function mustStopAfterFailure(delta) {
  return delta === null || delta === undefined || Number.isNaN(delta) || delta > 0;
}
