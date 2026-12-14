'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';

interface Change {
  id: string;
  slug: string;
  entryKind: string;
  change: 'NEW' | 'UPDATED' | 'MISSING';
  fields: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  note: string | null;
}
interface Run {
  id: string;
  startedAt: string;
  status: string;
  created: number;
  updated: number;
  protectedCount: number;
}
interface Payload {
  pending: { NEW: number; UPDATED: number; MISSING: number };
  runs: Run[];
  nextAllowedAt: string | null;
  changes: Change[];
  reverify: { slug: string; title: string; kind: string; reliability: string; reasons: string[] }[];
  canManage: boolean;
}
const LABEL = { NEW: 'Nouvelle fiche (brouillon)', UPDATED: 'Donnée modifiée', MISSING: 'Absente de la source' } as const;
const dt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));

export function LiveAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchData>>) => {
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.message);
  }, []);
  const fetchData = (csrf: string) => api<Payload>('/api/admin/veille', csrf);
  const load = async () => apply(await fetchData(csrfToken));
  useEffect(() => {
    void fetchData(csrfToken).then(apply);
  }, [csrfToken, apply]);

  async function refresh() {
    setBusy(true);
    const r = await api<{ created: number; updated: number; protectedCount: number; missing: number }>('/api/admin/veille', csrfToken, {
      method: 'POST',
    });
    setBusy(false);
    if (r.ok)
      fb.success(
        `Veille terminée : ${r.data.created} nouveauté(s) en brouillon, ${r.data.updated} mise(s) à jour, ${r.data.protectedCount} correction(s) manuelle(s) préservée(s), ${r.data.missing} absente(s) de la source.`,
      );
    else fb.error(r.message);
    await load();
  }
  async function decide(id: string, decision: 'VALIDATED' | 'REJECTED') {
    const r = await api(`/api/admin/veille/changes/${id}`, csrfToken, { method: 'POST', json: { decision } });
    if (r.ok) fb.success(decision === 'VALIDATED' ? 'Changement validé.' : 'Changement refusé.');
    else fb.error(r.message);
    await load();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const total = data.pending.NEW + data.pending.UPDATED + data.pending.MISSING;

  return (
    <div className="space-y-8">
      <section className="card p-5 text-sm" aria-label="Comment ça marche">
        <h2 className="text-base font-display font-medium">Comment ça marche, en trois temps</h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-3">
          <li className="rounded-lg border border-line p-3">
            <p className="font-medium">1. Lancer la veille</p>
            <p className="mt-1 text-dim">
              Le site va chercher les données du jeu (MetaForge et Steam uniquement) et les compare à vos fiches. Ça ne change rien de
              visible.
            </p>
          </li>
          <li className="rounded-lg border border-line p-3">
            <p className="font-medium">2. Relire les changements</p>
            <p className="mt-1 text-dim">
              Chaque différence arrive en brouillon. Vous voyez l’avant et l’après, puis vous choisissez Valider ou Refuser.
            </p>
          </li>
          <li className="rounded-lg border border-line p-3">
            <p className="font-medium">3. Les membres voient le résultat</p>
            <p className="mt-1 text-dim">
              Seuls les changements validés apparaissent dans ZOBIUM LIVE. Une fiche que vous avez corrigée à la main n’est jamais écrasée.
            </p>
          </li>
        </ol>
        <details className="mt-3 text-dim">
          <summary className="cursor-pointer select-none py-2 text-xs text-muted hover:text-fg">
            Que signifient « nouvelle », « modifiée », « absente » ?
          </summary>
          <ul className="space-y-1 pb-1 text-xs">
            <li>
              <strong className="text-fg">Nouvelle fiche</strong> : un élément existe dans la source mais pas chez vous. Valider crée la
              fiche (en brouillon à publier).
            </li>
            <li>
              <strong className="text-fg">Donnée modifiée</strong> : une valeur a changé dans la source (par exemple un chiffre). Valider
              met la fiche à jour.
            </li>
            <li>
              <strong className="text-fg">Absente de la source</strong> : l’élément n’est plus dans la source. Rien n’est supprimé : la
              fiche est seulement signalée « à revérifier ».
            </li>
          </ul>
          <p className="mt-2 text-xs">Recommandé : lancer la veille une fois par jour au plus (intervalle minimal : 15 minutes).</p>
        </details>
      </section>
      <section className="card flex flex-wrap items-center justify-between gap-3 p-5" aria-labelledby="lv-run">
        <div>
          <h2 id="lv-run" className="text-lg font-display font-medium">
            Rafraîchir les données du jeu
          </h2>
          <p className="text-sm text-dim tabular-nums">
            À relire : {data.pending.NEW} nouvelle(s) · {data.pending.UPDATED} modifiée(s) · {data.pending.MISSING} absente(s)
          </p>
        </div>
        {data.canManage ? (
          <button className="btn btn-primary min-h-11" onClick={() => void refresh()} disabled={busy}>
            {busy ? 'Veille en cours…' : 'Lancer la veille'}
          </button>
        ) : (
          <p className="text-sm text-dim">Lancer la veille et valider exigent « Administrer l’encyclopédie ».</p>
        )}
      </section>

      <section aria-labelledby="lv-changes" className="space-y-3">
        <h2 id="lv-changes" className="text-lg font-display font-medium">
          Changements à relire ({total})
        </h2>
        {data.changes.length === 0 ? (
          <Empty>Aucun changement en attente.</Empty>
        ) : (
          <ul className="space-y-3">
            {data.changes.map((c) => (
              <li key={c.id} className="card space-y-2 p-4">
                <p className="font-medium">
                  {c.slug} <span className="text-xs text-dim">· {LABEL[c.change]}</span>
                </p>
                {c.note && <p className="text-sm text-signal">{c.note}</p>}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-dim">
                        <th className="p-1 font-normal">Champ</th>
                        <th className="p-1 font-normal">Avant</th>
                        <th className="p-1 font-normal">Après</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(c.after ?? {})
                        .slice(0, 12)
                        .map((k) => (
                          <tr key={k}>
                            <td className="p-1">{k}</td>
                            <td className="p-1 text-dim">{show(c.before?.[k])}</td>
                            <td className="p-1">{show(c.after?.[k])}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {data.canManage && (
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-primary min-h-11" onClick={() => void decide(c.id, 'VALIDATED')}>
                      Valider
                    </button>
                    <button className="btn min-h-11" onClick={() => void decide(c.id, 'REJECTED')}>
                      Refuser
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="lv-rev" className="space-y-3">
        <h2 id="lv-rev" className="text-lg font-display font-medium">
          Fiches à revérifier ({data.reverify.length})
        </h2>
        {data.reverify.length === 0 ? (
          <Empty>Aucune fiche à revérifier.</Empty>
        ) : (
          <ul className="card divide-y divide-line">
            {data.reverify.map((r) => (
              <li key={r.slug} className="p-3 text-sm">
                <a className="underline" href={`/encyclopedie/${r.slug}`}>
                  {r.title}
                </a>
                <span className="text-dim"> · {r.reasons.join(', ')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="lv-hist" className="space-y-3">
        <h2 id="lv-hist" className="text-lg font-display font-medium">
          Historique des veilles
        </h2>
        {data.runs.length === 0 ? (
          <Empty>Aucune veille n’a encore été lancée.</Empty>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {data.runs.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3 tabular-nums">{dt.format(new Date(r.startedAt))}</td>
                    <td className="p-3">{r.status === 'OK' ? 'Réussie' : r.status === 'FAILED' ? 'Échec' : 'En cours'}</td>
                    <td className="p-3 tabular-nums text-dim">
                      {r.created} nouvelle(s) · {r.updated} maj · {r.protectedCount} protégée(s)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
