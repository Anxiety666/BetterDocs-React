'use client';

import Link from 'next/link';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { useGet } from './command-shared';

interface TR {
  confirmed: { userId: string; name: string }[];
  uncertain: { userId: string; name: string }[];
  substitutes: { userId: string; name: string }[];
  members: {
    userId: string;
    name: string;
    slot: string;
    state: 'unknown' | 'low' | 'partial' | 'ready';
    score: number | null;
    missing: string[];
  }[];
  readyCount: number;
  toPrepareCount: number;
  uncoveredNeeds: { assetId: string; label: string; missing: number }[];
  conflicts: { userId: string; name: string; otherEventId: string; otherTitle: string }[];
  unownedMissions: { id: string; title: string }[];
  objectives: { id: string; label: string; isMain: boolean; prepared: boolean }[];
  issues: { code: string; label: string; action: { label: string; href: string } }[];
  capacity: { min: number | null; max: number | null; confirmed: number };
}
const TONE = { unknown: '', low: 'low', partial: 'partial', ready: 'ready' } as const;
const LABEL = { unknown: 'À évaluer', low: 'À préparer', partial: 'En cours', ready: 'Prêt' } as const;
const SEVERE = new Set(['no_leader', 'under_staffed', 'conflict']);

/** Synthèse collective pour le responsable : qui est prêt, ce qui manque, et un lien direct pour chaque problème. */
export function TeamReadinessPanel({ id, reloadKey }: { id: string; reloadKey: number }) {
  const r = useGet<{ readiness: TR }>(`/api/command/operations/${id}/readiness?k=${reloadKey}`);
  if (r.loading && !r.data) return <Loading />;
  if (r.error || !r.data) return <ErrorBox message={r.error ?? 'Synthèse indisponible.'} onRetry={() => void r.reload()} />;
  const t = r.data.readiness;
  return (
    <section className="cc-deck space-y-4 p-4 sm:p-5" aria-labelledby="tr-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cc-label">Synthèse du responsable</p>
          <h2 id="tr-title" className="display text-xl sm:text-2xl">
            {t.issues.length === 0
              ? 'Rien ne bloque cette opération'
              : `${t.issues.length} point${t.issues.length > 1 ? 's' : ''} à régler`}
          </h2>
        </div>
        <dl className="flex flex-wrap gap-4 text-center">
          {[
            ['Confirmés', t.capacity.confirmed + (t.capacity.max ? ` / ${t.capacity.max}` : '')],
            ['Incertains', String(t.uncertain.length)],
            ['Remplaçants', String(t.substitutes.length)],
            ['Prêts', `${t.readyCount} / ${t.members.length}`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] text-dim">{k}</dt>
              <dd className="tabular-nums text-xl font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {t.issues.length > 0 && (
        <ul className="space-y-2">
          {t.issues.map((i) => (
            <li key={i.code} className="cc-issue" data-tone={SEVERE.has(i.code) ? 'low' : 'partial'}>
              <span className="text-sm">{i.label}</span>
              <Link href={i.action.href} className="btn-quiet btn !py-1 text-sm">
                {i.action.label}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="sec-title">Préparation des membres</h3>
          {t.members.length === 0 ? (
            <Empty>Aucun participant retenu ni confirmé pour l’instant.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {t.members.map((m) => (
                <li key={m.userId} className="cc-member">
                  <span className="text-sm">
                    {m.name}
                    {m.missing.length > 0 && <span className="block text-xs text-dim">Manque : {m.missing.join(', ')}</span>}
                  </span>
                  <span className="cc-pill" data-tone={TONE[m.state]}>
                    {LABEL[m.state]}
                    {m.score !== null && <span className="tabular-nums">{m.score} %</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-3">
          <div>
            <h3 className="sec-title">Besoins matériels non couverts</h3>
            {t.uncoveredNeeds.length === 0 ? (
              <p className="text-sm text-dim">Tous les besoins sont couverts par l’équipement déclaré.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {t.uncoveredNeeds.map((n) => (
                  <li key={n.assetId} className="flex justify-between gap-2">
                    <span>{n.label}</span>
                    <span className="cc-pill" data-tone="low">
                      Manque {n.missing}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {t.conflicts.length > 0 && (
            <div>
              <h3 className="sec-title">Conflits horaires</h3>
              <ul className="space-y-1 text-sm">
                {t.conflicts.map((c) => (
                  <li key={c.userId + c.otherEventId}>
                    {c.name} est aussi inscrit à{' '}
                    <Link href={`/commandement/operations/${c.otherEventId}`} className="underline">
                      {c.otherTitle}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {t.unownedMissions.length > 0 && (
            <div>
              <h3 className="sec-title">Missions sans responsable</h3>
              <ul className="list-inside list-disc text-sm">
                {t.unownedMissions.map((m) => (
                  <li key={m.id}>{m.title}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-dim">
        Équipement = ce que les membres ont déclaré eux-mêmes, jamais leur inventaire en jeu. Aucune donnée financière n’est utilisée.
      </p>
    </section>
  );
}
