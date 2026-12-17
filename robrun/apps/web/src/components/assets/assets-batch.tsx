'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';

interface Row {
  slug: string;
  nameEn: string;
  nameFr: string | null;
  category: string;
  imagePath: string | null;
}
interface Resp {
  items: Row[];
  total: number;
}
interface BatchResp {
  done: string[];
  failed: { slug: string; code: string }[];
}

/**
 * Validation GROUPÉE des images proposées par l'importation par lots : aperçu de chaque image (affichage réservé aux administrateurs, rien n'est public
 * tant que le lot n'est pas validé), sélection, UNE licence décrite pour tout le lot. Les objets non cochés restent « à valider ».
 */
export function AssetsBatchPanel({ csrfToken, onChanged }: { csrfToken: string; onChanged: () => void }) {
  const fb = useFeedback();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [license, setLicense] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchRows = useCallback(() => api<Resp>('/api/admin/ressources?statut=PROPOSED&page=1', csrfToken), [csrfToken]);
  const apply = useCallback((r: Awaited<ReturnType<typeof fetchRows>>) => {
    if (r.ok) {
      setRows(r.data.items);
      setTotal(r.data.total);
    }
  }, []);
  useEffect(() => {
    void fetchRows().then(apply);
  }, [fetchRows, apply]);

  if (!rows || rows.length === 0) return null;
  const all = sel.size === rows.length;

  async function run(action: 'validate' | 'reject') {
    setBusy(true);
    const json =
      action === 'validate' ? { action, slugs: [...sel], license: license.trim() } : { action, slugs: [...sel], reason: reason.trim() };
    const r = await api<BatchResp>('/api/admin/ressources/lot', csrfToken, { method: 'POST', json });
    setBusy(false);
    if (r.ok) {
      fb.success(
        `${r.data.done.length} image(s) ${action === 'validate' ? 'validée(s)' : 'rejetée(s)'}${r.data.failed.length ? `, ${r.data.failed.length} échec(s)` : ''}.`,
      );
      setSel(new Set());
      setLicense('');
      setReason('');
      apply(await fetchRows());
      onChanged();
    } else fb.error(r.message);
  }

  return (
    <section className="card space-y-4 p-4" aria-labelledby="as-batch">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="as-batch" className="text-lg font-display font-medium">
          Lot à valider ({total})
        </h2>
        <button type="button" className="btn min-h-11" onClick={() => setSel(all ? new Set() : new Set(rows.map((r) => r.slug)))}>
          {all ? 'Tout désélectionner' : 'Tout sélectionner'}
        </button>
      </div>
      <p className="text-sm text-dim">
        Images proposées par l’importation par lots (association par identifiant). Vérifiez chaque aperçu, cochez, puis décrivez
        l’autorisation de l’éditeur : elle s’applique à tout le lot et rien n’est affiché avant la validation.
      </p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
        {rows.map((r) => (
          <li key={r.slug}>
            <label className="da-slot flex min-h-11 cursor-pointer flex-col items-center gap-1 rounded-lg border border-line p-2 text-center has-[:checked]:border-[var(--u)]">
              <input
                type="checkbox"
                className="sr-only"
                checked={sel.has(r.slug)}
                onChange={() => {
                  const n = new Set(sel);
                  if (n.has(r.slug)) n.delete(r.slug);
                  else n.add(r.slug);
                  setSel(n);
                }}
              />
              {r.imagePath ? (
                // eslint-disable-next-line @next/next/no-img-element -- aperçu d'administration d'un fichier local proposé
                <img src={r.imagePath} alt="" width={64} height={64} loading="lazy" className="size-16 object-contain" />
              ) : null}
              <span className="line-clamp-2 text-xs">{r.nameFr ?? r.nameEn}</span>
              <span className="text-[10px] text-muted">{sel.has(r.slug) ? 'Sélectionnée' : 'À valider'}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label htmlFor="as-lic" className="text-sm font-medium">
            Autorisation ou licence (5 à 300 caractères)
          </label>
          <input id="as-lic" className="input mt-1 min-h-11 w-full" value={license} onChange={(e) => setLicense(e.target.value)} />
          <button
            type="button"
            className="btn-primary mt-2 min-h-11"
            disabled={busy || sel.size === 0 || license.trim().length < 5}
            onClick={() => void run('validate')}
          >
            Valider {sel.size} image(s)
          </button>
        </div>
        <div>
          <label htmlFor="as-rej" className="text-sm font-medium">
            Motif de rejet
          </label>
          <input id="as-rej" className="input mt-1 min-h-11 w-full" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button
            type="button"
            className="btn mt-2 min-h-11"
            disabled={busy || sel.size === 0 || reason.trim().length < 3}
            onClick={() => void run('reject')}
          >
            Rejeter {sel.size} image(s)
          </button>
        </div>
      </div>
    </section>
  );
}
