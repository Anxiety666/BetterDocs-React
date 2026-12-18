'use client';

import { GameItemVisual } from '../assets/game-images';
import { glyphKindOf } from '@/lib/glyph-kind';
import Link from 'next/link';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { Countdown, OpLink, ReadinessPill, fmtDay, fmtTime, useGet, useNow } from './command-shared';

interface Plan {
  readiness: { score: number | null; state: 'unknown' | 'low' | 'partial' | 'ready' };
  checklist: { id: string; scope: string; label: string; done: boolean; progress?: string }[];
  objectives: { id: string; label: string; isMain: boolean }[];
  loadout: { id: string; assetId?: string; label: string; quantity: number }[];
  roster: { userId: string; name: string; slot: string }[];
  lifecycleLabel?: string;
}
interface Prep {
  serverNow: string;
  next: {
    eventId: string;
    startsAt: string;
    serverName: string | null;
    regionLabel: string;
    message: string;
    counts: { present: number; maybe: number; absent: number };
    plan: Plan | null;
  } | null;
  history: { eventId: string; startsAt: string; serverName: string | null; status: string; attended: number; registered: number }[];
}

/** Préparation du Wipe : lecture seule. Ne lance aucun Wipe, ne touche à aucune finance ni saison. */
export function CommandWipe() {
  const { data, error, loading, reload } = useGet<Prep>('/api/command/wipe');
  const now = useNow(data?.serverNow);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox message={error} onRetry={() => void reload()} />;
  if (!data) return null;
  const n = data.next;
  return (
    <div className="space-y-5">
      <p className="max-w-prose text-sm text-dim">
        Cette page prépare le départ collectif. Elle ne déclenche <strong>aucun Wipe</strong> et ne modifie ni les finances ni les saisons :
        le Wipe financier reste une action distincte, manuelle et à deux administrateurs.
      </p>
      {!n ? (
        <Empty>
          Aucun départ collectif n’est planifié. Un responsable le planifie depuis « Départ collectif » (administration) : la préparation
          apparaîtra ici.
        </Empty>
      ) : (
        <section className="cc-deck p-5 sm:p-7" aria-labelledby="wp-h">
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
            <div className="space-y-3">
              <p className="cc-label" id="wp-h">
                Prochain départ collectif
              </p>
              <h2 className="display text-2xl sm:text-3xl">{n.serverName ?? 'Serveur à déterminer'}</h2>
              <p className="text-sm text-dim">
                {n.regionLabel} · {fmtDay(n.startsAt)} à {fmtTime(n.startsAt)}
              </p>
              {n.message && <p className="max-w-prose text-sm">{n.message}</p>}
              <div className="flex flex-wrap gap-2">
                <ReadinessPill r={n.plan?.readiness ?? null} />
                <span className="cc-pill" data-tone="ready">
                  {n.counts.present} présent{n.counts.present > 1 ? 's' : ''}
                </span>
                <span className="cc-pill">
                  {n.counts.maybe} incertain{n.counts.maybe > 1 ? 's' : ''}
                </span>
                <span className="cc-pill">
                  {n.counts.absent} absent{n.counts.absent > 1 ? 's' : ''}
                </span>
              </div>
            </div>
            <div className="space-y-3 lg:text-right">
              <p className="text-xs text-dim">Départ</p>
              <Countdown to={n.startsAt} now={now} />
              <div>
                <OpLink id={n.eventId} className="btn">
                  Ouvrir le plan
                </OpLink>
              </div>
            </div>
          </div>
          {n.plan ? (
            <div className="mt-6 grid gap-4 border-t border-line pt-5 md:grid-cols-3">
              <div>
                <h3 className="sec-title">Objectifs de départ</h3>
                {n.plan.objectives.length === 0 ? (
                  <p className="mt-2 text-sm text-dim">Pas encore définis.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {n.plan.objectives.map((o) => (
                      <li key={o.id}>
                        {o.isMain ? '★ ' : '· '}
                        {o.label}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="sec-title">Checklist du clan</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {n.plan.checklist
                    .filter((c) => c.scope === 'TEAM')
                    .map((c) => (
                      <li key={c.id}>
                        <span aria-hidden="true">{c.done ? '☑' : '☐'}</span>{' '}
                        <span className={c.done ? 'text-dim line-through' : ''}>{c.label}</span>
                        <span className="sr-only">{c.done ? ' (fait)' : ' (à faire)'}</span>
                      </li>
                    ))}
                  {n.plan.checklist.filter((c) => c.scope === 'TEAM').length === 0 && <li className="text-dim">Aucune case définie.</li>}
                </ul>
              </div>
              <div>
                <h3 className="sec-title">Équipes et équipement</h3>
                <p className="mt-2 text-sm text-dim">
                  {n.plan.roster.length} participant{n.plan.roster.length > 1 ? 's' : ''} retenu{n.plan.roster.length > 1 ? 's' : ''} ·{' '}
                  {n.plan.loadout.length} élément{n.plan.loadout.length > 1 ? 's' : ''} d’équipement recommandé
                  {n.plan.loadout.length > 1 ? 's' : ''}
                </p>
                {n.plan.loadout.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2" aria-label="Équipement recommandé">
                    {n.plan.loadout.slice(0, 8).map((l) => (
                      <li
                        key={l.id}
                        className="flex w-20 flex-col items-center gap-1 rounded-lg border border-line bg-black/20 p-2 text-center"
                      >
                        <GameItemVisual slug={l.assetId} kind={glyphKindOf(l.label)} className="h-9 w-full text-dim" />
                        <span className="line-clamp-2 text-[11px] leading-tight">
                          {l.label} <span className="text-dim">×{l.quantity}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-5 border-t border-line pt-4 text-sm text-dim">
              Ce départ n’a pas encore de plan de préparation. Ouvrez-le pour y ajouter objectifs, checklist et équipement.
            </p>
          )}
        </section>
      )}
      <section className="card space-y-2 p-4" aria-labelledby="wp-hist">
        <h2 id="wp-hist" className="sec-title">
          Départs précédents
        </h2>
        {data.history.length === 0 ? (
          <p className="text-sm text-dim">Aucun départ passé enregistré.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {data.history.map((h) => (
              <li key={h.eventId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <OpLink id={h.eventId} className="hover:text-[var(--u)]">
                  {fmtDay(h.startsAt)} · {h.serverName ?? 'Serveur non précisé'}
                </OpLink>
                <span className="text-xs text-dim">
                  {h.status === 'CANCELLED'
                    ? 'Annulé'
                    : `${h.registered} inscrit${h.registered > 1 ? 's' : ''} · ${h.attended} présent${h.attended > 1 ? 's' : ''} marqué${h.attended > 1 ? 's' : ''}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-dim">
        Planification et annonce :{' '}
        <Link href="/admin/depart-collectif" className="underline">
          départ collectif
        </Link>{' '}
        (droit « planifier le départ collectif »).
      </p>
    </div>
  );
}
