// Non-régression de l'atelier de génération (incident j018, phase 12.9.4) : aucune tâche ne part sans lot explicitement
// sélectionné, chaque lot a son budget, les tâches anciennes/refusées restent inactives, une requête refusée est
// traitée comme potentiellement facturable. Aucune requête réseau : fonctions pures + refus de la CLI avant tout appel.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../..');
const modPath = path.join(root, 'tools/imagegen/lib/batch.mjs');

interface Job {
  id: string;
  status: string;
  batchId?: string;
  legacyStatus?: string;
  note?: string;
}
interface Batch {
  id: string;
  label: string;
  maxSpendPollen: number;
  spentPollen: number;
  status: string;
  jobIds: string[];
}
interface Q {
  jobs: Job[];
  batches?: Record<string, Batch>;
  guardVersion?: number;
}
interface BatchApi {
  quarantineLegacy: (q: Q) => number;
  createBatch: (q: Q, o: { label: string; maxSpendPollen: number; jobIds?: string[] }) => Batch;
  addJobToBatch: (q: Q, b: string, j: string) => Job;
  selectRunnable: (q: Q, b: string) => Job[];
  checkBatchBudget: (b: Batch, reserve: number) => unknown;
  recordBatchSpend: (b: Batch, d: number) => number;
  classifyFailure: (e: unknown) => { moderation: boolean; potentiallyBillable: boolean };
  mustStopAfterFailure: (d: number | null | undefined) => boolean;
}
const load = async (): Promise<BatchApi> => (await import(/* @vite-ignore */ modPath)) as BatchApi;
const queue = (): Q => ({
  jobs: [
    { id: 'j018', status: 'pending' }, // ancienne tâche (modérée puis remise en attente)
    { id: 'j019', status: 'waiting' },
    { id: 'j020', status: 'blocked' },
    { id: 'j021', status: 'refused' },
    { id: 'j022', status: 'failed' },
  ],
});
/** Nouvelles tâches, créées APRÈS la mise en place des lots. */
const addNew = (q: Q) => q.jobs.push({ id: 'j030', status: 'pending' }, { id: 'j031', status: 'pending' });

describe('atelier de génération : lots (incident j018)', () => {
  it('met en quarantaine UNE fois les tâches antérieures aux lots', async () => {
    const m = await load();
    const q = queue();
    expect(m.quarantineLegacy(q)).toBeGreaterThan(0);
    expect(q.jobs.slice(0, 3).map((j) => j.status)).toEqual(['inactive', 'inactive', 'inactive']);
    expect(q.jobs[3]!.status).toBe('refused');
    expect(m.quarantineLegacy(q)).toBe(0); // idempotent
  });

  it('refuse toute exécution sans lot sélectionné ou avec un lot inconnu', async () => {
    const m = await load();
    const q = queue();
    q.batches = {};
    expect(() => m.selectRunnable(q, '')).toThrow(/obligatoire/);
    expect(() => m.selectRunnable(q, 'b999')).toThrow(/inconnu/);
  });

  it("n'exécute que les tâches du lot sélectionné, jamais celles d'un autre lot ni les anciennes", async () => {
    const m = await load();
    const q = queue();
    m.quarantineLegacy(q);
    addNew(q);
    const b1 = m.createBatch(q, { label: 'Lot A', maxSpendPollen: 0.1, jobIds: ['j030'] });
    const b2 = m.createBatch(q, { label: 'Lot B', maxSpendPollen: 0.1, jobIds: ['j031'] });
    expect(m.selectRunnable(q, b1.id).map((j) => j.id)).toEqual(['j030']);
    expect(m.selectRunnable(q, b2.id).map((j) => j.id)).toEqual(['j031']);
  });

  it('ne laisse pas réactiver une tâche ancienne, refusée, échouée ou suspendue', async () => {
    const m = await load();
    const q = queue();
    m.quarantineLegacy(q);
    addNew(q);
    const b = m.createBatch(q, { label: 'Lot A', maxSpendPollen: 0.1 });
    for (const id of ['j018', 'j019', 'j020', 'j021', 'j022']) expect(() => m.addJobToBatch(q, b.id, id)).toThrow(/inactive|état/);
    m.addJobToBatch(q, b.id, 'j030');
    expect(() => m.createBatch(q, { label: 'Lot C', maxSpendPollen: 0.1, jobIds: ['j030'] })).toThrow(/déjà au lot/);
  });

  it('applique le budget PROPRE au lot', async () => {
    const m = await load();
    const q = queue();
    addNew(q);
    const b = m.createBatch(q, { label: 'Lot A', maxSpendPollen: 0.1, jobIds: ['j030'] });
    expect(() => m.checkBatchBudget(b, 0.135)).toThrow(/budget du lot/);
    expect(m.checkBatchBudget(b, 0.05)).toBeTruthy();
    m.recordBatchSpend(b, 0.06);
    expect(() => m.checkBatchBudget(b, 0.05)).toThrow(/budget du lot/);
    expect(() => m.createBatch(q, { label: 'x', maxSpendPollen: 0 })).toThrow();
  });

  it('traite une requête refusée comme potentiellement facturable et arrête si le solde est illisible ou en baisse', async () => {
    const m = await load();
    const refus = m.classifyFailure(new Error('pollinations: HTTP 422 {"code":"content_policy_violation"} stop_reason=refusal'));
    expect(refus).toMatchObject({ moderation: true, potentiallyBillable: true });
    expect(m.classifyFailure(new Error('timeout')).potentiallyBillable).toBe(true);
    expect(m.mustStopAfterFailure(null)).toBe(true);
    expect(m.mustStopAfterFailure(undefined)).toBe(true);
    expect(m.mustStopAfterFailure(0.03375)).toBe(true);
    expect(m.mustStopAfterFailure(0)).toBe(false);
  });

  it('la CLI refuse « run » sans lot, avant toute requête réseau', () => {
    const r = spawnSync(process.execPath, [path.join(root, 'tools/imagegen/cli.mjs'), 'run', '--paid-budget'], {
      encoding: 'utf8',
      timeout: 20_000,
      env: { ...process.env, HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1' },
    });
    expect(r.status).not.toBe(0);
    expect(`${r.stdout}${r.stderr}`).toMatch(/--batch=<id> est obligatoire/);
  });
});
