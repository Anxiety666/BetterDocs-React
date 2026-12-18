'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { Countdown, fmtDay, fmtTime, useGet, useNow } from './command-shared';

export interface Need {
  assetId: string;
  label: string;
  needed: number;
  declared: number;
  missing: number;
  alternative: string | null;
}
interface Prep {
  next: null | {
    eventId: string;
    title: string;
    startsAt: string;
    endsAt: string;
    kindLabel: string;
    lifecycleLabel: string | null;
    difficulty: string | null;
    mainObjective: string | null;
    briefing: string;
    prerequisites: string;
    leaderName: string | null;
    myResponse: string | null;
    mySlot: 'PRIMARY' | 'SUBSTITUTE' | null;
    registered: boolean;
    squads: { id: string; name: string; leaderName: string | null }[];
    needs: Need[];
    personalChecklist: { id: string; label: string; done: boolean }[];
    teamChecklist: { done: number; total: number };
    readiness: { score: number | null; state: 'unknown' | 'low' | 'partial' | 'ready' };
  };
  later: { eventId: string; title: string; startsAt: string }[];
  missions: {
    id: string;
    title: string;
    status: string;
    priority: string;
    dueAt: string | null;
    overdue: boolean;
    eventId: string | null;
  }[];
  gear: { assetId: string; label: string; quantity: number }[];
  availability: { weekly: number; oneOff: number; hasPreference: boolean };
  progression: { href: string; note: string };
}

const TONE = { unknown: '', low: 'low', partial: 'partial', ready: 'ready' } as const;
const LABEL = { unknown: 'À évaluer', low: 'À préparer', partial: 'En préparation', ready: 'Prêt' } as const;

/** Anneau de préparation : valeur = pourcentage ; jamais présenté comme une mesure du jeu. */
export function ReadyRing({ score, state, size = 112 }: { score: number | null; state: keyof typeof TONE; size?: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const v = score ?? 0;
  return (
    <figure className="cc-ring m-0" data-tone={TONE[state]} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" role="img" aria-label={score === null ? 'Préparation à évaluer' : `Préparation ${score} pour cent`}>
        <circle cx="50" cy="50" r={r} className="cc-ring-bg" />
        <circle cx="50" cy="50" r={r} className="cc-ring-fg" strokeDasharray={`${(c * v) / 100} ${c}`} transform="rotate(-90 50 50)" />
      </svg>
      <figcaption>
        <span className="tabular-nums text-xl font-semibold">{score === null ? '—' : `${score}%`}</span>
        <span className="text-[11px] text-dim">{LABEL[state]}</span>
      </figcaption>
    </figure>
  );
}

export function CommandPrep({ csrfToken, canRespond }: { csrfToken: string; canRespond: boolean }) {
  const prep = useGet<{ serverNow: string; preparation: Prep | null }>('/api/command/preparation');
  const now = useNow();
  const fb = useFeedback();
  if (prep.loading && !prep.data) return <Loading />;
  if (prep.error || !prep.data?.preparation)
    return <ErrorBox message={prep.error ?? 'Préparation indisponible.'} onRetry={() => void prep.reload()} />;
  const p = prep.data.preparation;
  const n = p.next;

  async function tick(itemId: string, done: boolean) {
    if (!n) return;
    const r = await api(`/api/command/operations/${n.eventId}/actions`, csrfToken, {
      method: 'POST',
      json: { action: 'tick', itemId, done },
    });
    if (r.ok) void prep.reload();
    else fb.error(r.message);
  }
  async function saveGear(gear: { assetId: string; quantity: number }[], msg = 'Équipement déclaré enregistré.') {
    const r = await api('/api/command/availability', csrfToken, { method: 'PUT', json: { gear } });
    if (r.ok) {
      fb.success(msg);
      void prep.reload();
    } else fb.error(r.message);
  }

  return (
    <div className="space-y-5">
      {!n ? (
        <section className="cc-deck p-5 sm:p-7">
          <p className="cc-label">Ma préparation</p>
          <h2 className="display text-2xl sm:text-3xl">Rien à préparer pour l’instant</h2>
          <p className="mt-2 max-w-prose text-sm text-dim">
            Dès qu’une opération vous concerne, votre briefing, votre équipement manquant et vos cases à cocher apparaissent ici.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/commandement?vue=calendrier" className="btn">
              Voir le calendrier
            </Link>
            <Link href="/commandement?vue=disponibilites" className="btn-quiet btn">
              Déclarer mes disponibilités
            </Link>
          </div>
        </section>
      ) : (
        <section className="cc-deck p-5 sm:p-7" aria-labelledby="pp-next">
          <div className="grid gap-6 lg:grid-cols-[auto_1fr_auto] lg:items-center">
            <ReadyRing score={n.readiness.score} state={n.readiness.state} />
            <div className="space-y-2">
              <p className="cc-label" id="pp-next">
                {n.registered ? 'Votre prochaine opération' : 'Prochaine opération du clan'}
              </p>
              <h2 className="display text-2xl leading-tight sm:text-3xl">
                <Link href={`/commandement/operations/${n.eventId}`} className="hover:text-[var(--u)]">
                  {n.title}
                </Link>
              </h2>
              <p className="text-sm text-dim">
                {n.kindLabel} · {fmtDay(n.startsAt)} à {fmtTime(n.startsAt)}
                {n.leaderName ? ` · responsable : ${n.leaderName}` : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                {n.lifecycleLabel && <span className="cc-pill">{n.lifecycleLabel}</span>}
                {n.mySlot && (
                  <span className="cc-pill" data-tone="ready">
                    {n.mySlot === 'PRIMARY' ? 'Titulaire' : 'Remplaçant'}
                  </span>
                )}
                {!n.mySlot && n.myResponse === 'PRESENT' && (
                  <span className="cc-pill" data-tone="ready">
                    Inscrit
                  </span>
                )}
                {n.myResponse === 'MAYBE' && (
                  <span className="cc-pill" data-tone="partial">
                    Peut-être
                  </span>
                )}
                {!n.registered && <span className="cc-pill">Pas encore inscrit</span>}
                {n.squads.map((s) => (
                  <span key={s.id} className="cc-pill" title={s.leaderName ? `Chef : ${s.leaderName}` : undefined}>
                    Escouade {s.name}
                  </span>
                ))}
              </div>
              {n.mainObjective && (
                <p className="text-sm">
                  <strong>Objectif :</strong> {n.mainObjective}
                </p>
              )}
            </div>
            <div className="space-y-2 lg:text-right">
              <p className="text-xs text-dim">Départ dans</p>
              <Countdown to={n.startsAt} now={now} />
              <Link href={`/commandement/operations/${n.eventId}`} className="btn mt-1 inline-flex">
                Briefing complet
              </Link>
            </div>
          </div>
        </section>
      )}

      {n && (
        <div className="grid gap-5 lg:grid-cols-3">
          <section className="card space-y-2 p-4" aria-labelledby="pp-todo">
            <h2 id="pp-todo" className="sec-title">
              À faire avant le départ
            </h2>
            {n.personalChecklist.length === 0 ? (
              <Empty>Aucune case personnelle pour cette opération.</Empty>
            ) : (
              <ul className="space-y-1.5">
                {n.personalChecklist.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={c.done}
                        disabled={!canRespond}
                        onChange={(e) => void tick(c.id, e.target.checked)}
                      />
                      <span className={c.done ? 'text-dim line-through' : ''}>{c.label}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {n.teamChecklist.total > 0 && (
              <p className="border-t border-line pt-2 text-xs text-dim">
                Côté équipe : {n.teamChecklist.done}/{n.teamChecklist.total} cases validées par le responsable.
              </p>
            )}
            {n.prerequisites && (
              <p className="border-t border-line pt-2 text-sm">
                <strong>Prérequis :</strong> {n.prerequisites}
              </p>
            )}
          </section>

          <section className="card space-y-2 p-4" aria-labelledby="pp-gear">
            <h2 id="pp-gear" className="sec-title">
              Équipement recommandé
            </h2>
            {n.needs.length === 0 ? (
              <Empty>Aucun équipement individuel demandé.</Empty>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {n.needs.map((x) => (
                  <li key={x.assetId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {x.label} <span className="text-dim">× {x.needed}</span>
                      {x.alternative && <span className="block text-xs text-dim">Alternative : {x.alternative}</span>}
                    </span>
                    {x.missing === 0 ? (
                      <span className="cc-pill" data-tone="ready">
                        Déclaré
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="cc-pill cursor-pointer"
                        data-tone="low"
                        disabled={!canRespond}
                        onClick={() =>
                          void saveGear(mergeGear(p.gear, x.assetId, x.needed), `« ${x.label} » ajouté à votre équipement déclaré.`)
                        }
                        title="Je l’ai : l’ajouter à mon équipement déclaré"
                      >
                        Manque {x.missing} · je l’ai
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-dim">Comparé à ce que vous avez déclaré ci-dessous, pas à votre inventaire en jeu.</p>
          </section>

          <section className="card space-y-2 p-4" aria-labelledby="pp-brief">
            <h2 id="pp-brief" className="sec-title">
              Briefing
            </h2>
            {n.briefing ? (
              <p className="line-clamp-[10] whitespace-pre-line text-sm">{n.briefing}</p>
            ) : (
              <Empty>Pas de briefing pour l’instant.</Empty>
            )}
            <Link href={`/commandement/operations/${n.eventId}`} className="text-sm underline">
              Lire le briefing complet
            </Link>
          </section>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <GearEditor gear={p.gear} canRespond={canRespond} onSave={saveGear} />
        <div className="space-y-5">
          <section className="card space-y-2 p-4" aria-labelledby="pp-miss">
            <h2 id="pp-miss" className="sec-title">
              Mes missions
            </h2>
            {p.missions.length === 0 ? (
              <Empty>Aucune mission ne vous est confiée.</Empty>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {p.missions.slice(0, 6).map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{m.title}</span>
                    <span className="flex gap-1.5">
                      {m.overdue && (
                        <span className="cc-pill" data-tone="low">
                          En retard
                        </span>
                      )}
                      {m.status === 'BLOCKED' && (
                        <span className="cc-pill" data-tone="low">
                          Bloquée
                        </span>
                      )}
                      {m.dueAt && !m.overdue && <span className="cc-pill">{fmtDay(m.dueAt)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/commandement?vue=missions" className="text-sm underline">
              Tableau des missions
            </Link>
          </section>
          <section className="card space-y-2 p-4" aria-labelledby="pp-av">
            <h2 id="pp-av" className="sec-title">
              Mes disponibilités
            </h2>
            <p className="text-sm">
              {p.availability.weekly + p.availability.oneOff === 0
                ? 'Vous n’avez encore rien déclaré. C’est facultatif, mais cela aide les responsables à choisir un bon créneau.'
                : `${p.availability.weekly} créneau(x) hebdomadaire(s), ${p.availability.oneOff} ponctuel(s) ou absence(s).`}
            </p>
            <Link href="/commandement?vue=disponibilites" className="text-sm underline">
              Gérer mes disponibilités
            </Link>
          </section>
          <section className="card space-y-2 p-4" aria-labelledby="pp-prog">
            <h2 id="pp-prog" className="sec-title">
              Progression liée
            </h2>
            <p className="text-sm text-dim">{p.progression.note}</p>
            <Link href={p.progression.href} className="text-sm underline">
              Voir mes défis et objectifs
            </Link>
          </section>
          {p.later.length > 0 && (
            <section className="card space-y-1 p-4">
              <h2 className="sec-title">Ensuite</h2>
              <ul className="space-y-1 text-sm">
                {p.later.map((l) => (
                  <li key={l.eventId}>
                    <Link href={`/commandement/operations/${l.eventId}`} className="hover:text-[var(--u)]">
                      {l.title}
                    </Link>{' '}
                    <span className="text-xs text-dim">{fmtDay(l.startsAt)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function mergeGear(gear: { assetId: string; quantity: number }[], assetId: string, quantity: number) {
  const out = gear.map((g) => ({ assetId: g.assetId, quantity: g.quantity }));
  const i = out.findIndex((g) => g.assetId === assetId);
  if (i >= 0) out[i] = { assetId, quantity: Math.max(out[i]!.quantity, quantity) };
  else out.push({ assetId, quantity });
  return out;
}

/** Éditeur d'équipement DÉCLARÉ : recherche dans le catalogue central, quantité, retrait. Rien n'est lu dans le jeu. */
export function GearEditor({
  gear,
  canRespond,
  onSave,
}: {
  gear: { assetId: string; label: string; quantity: number }[];
  canRespond: boolean;
  onSave: (g: { assetId: string; quantity: number }[]) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const res = useGet<{ assets: { id: string; label: string; category: string }[] }>(
    q.trim().length >= 2 ? `/api/command/assets?q=${encodeURIComponent(q.trim())}` : null,
  );
  const plain = gear.map((g) => ({ assetId: g.assetId, quantity: g.quantity }));
  const set = (assetId: string, quantity: number) =>
    onSave(
      quantity <= 0
        ? plain.filter((g) => g.assetId !== assetId)
        : plain.map((g) => (g.assetId === assetId ? { ...g, quantity: Math.min(quantity, 9999) } : g)),
    );
  return (
    <section className="card space-y-3 p-4" aria-labelledby="pp-decl">
      <h2 id="pp-decl" className="sec-title">
        Mon équipement déclaré
      </h2>
      <p className="rounded-lg border border-line bg-[var(--u-soft)] p-2.5 text-xs text-dim">
        Ce que <strong>vous</strong> indiquez ici est une déclaration, visible des responsables d’opération pour préparer l’équipe. Ce n’est
        pas votre inventaire réel dans ROB RUN, auquel ce site n’a aucun accès.
      </p>
      {gear.length === 0 ? (
        <Empty>Rien de déclaré. Cherchez un objet ci-dessous ou utilisez « je l’ai » sur l’équipement recommandé.</Empty>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {gear.map((g) => (
            <li key={g.assetId} className="flex items-center justify-between gap-2 py-1.5">
              <span>{g.label}</span>
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  className="btn-quiet btn !px-3 !py-1"
                  aria-label={`Moins de ${g.label}`}
                  disabled={!canRespond}
                  onClick={() => void set(g.assetId, g.quantity - 1)}
                >
                  −
                </button>
                <span className="w-8 text-center tabular-nums" aria-live="polite">
                  {g.quantity}
                </span>
                <button
                  type="button"
                  className="btn-quiet btn !px-3 !py-1"
                  aria-label={`Plus de ${g.label}`}
                  disabled={!canRespond}
                  onClick={() => void set(g.assetId, g.quantity + 1)}
                >
                  +
                </button>
                <button type="button" className="btn-quiet btn !py-1 text-xs" disabled={!canRespond} onClick={() => void set(g.assetId, 0)}>
                  Retirer
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {canRespond && (
        <div>
          <label className="block text-xs text-dim">
            Ajouter un objet du catalogue
            <input className="input mt-1 block w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Au moins 2 lettres" />
          </label>
          {res.data && (
            <ul className="mt-1 max-h-44 overflow-auto rounded-lg border border-line">
              {res.data.assets.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm hover:bg-[var(--u-soft)]"
                    onClick={() => void onSave(mergeGear(plain, a.id, 1)).then(() => setQ(''))}
                  >
                    {a.label} <span className="text-xs text-dim">· {a.category}</span>
                  </button>
                </li>
              ))}
              {res.data.assets.length === 0 && <li className="px-3 py-2 text-sm text-dim">Aucun objet trouvé.</li>}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
