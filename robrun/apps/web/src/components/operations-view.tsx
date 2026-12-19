'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';
import { CardAvatar } from './identity/card-bits';
import {
  Countdown,
  RESPONSE_LABEL,
  formatDuration,
  formatParis,
  type EventView,
  type ParticipantView,
  type Response,
} from './event-shared';

interface Upcoming {
  serverNow: string;
  events: EventView[];
}
interface History {
  events: EventView[];
  total: number;
  page: number;
  pageCount: number;
  mine: { answeredPresent: number; attended: number; noShow: number };
  members?: { name: string; answeredPresent: number; attended: number; noShow: number }[];
}
const RESPONSES: Response[] = ['PRESENT', 'MAYBE', 'ABSENT'];

function Participants({ id, csrf }: { id: string; csrf: string }) {
  const [data, setData] = useState<{ participants: ParticipantView[] } | null | 'err'>(null);
  useEffect(() => {
    void api<{ participants: ParticipantView[] }>(`/api/events/${id}`, csrf).then((r) => setData(r.ok ? r.data : 'err'));
  }, [id, csrf]);
  if (data === null) return <Loading />;
  if (data === 'err') return <p className="hint">Liste indisponible pour le moment.</p>;
  if (data.participants.length === 0) return <p className="hint">Personne n’a encore répondu.</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {RESPONSES.map((k) => (
        <div key={k}>
          <p className="label">{RESPONSE_LABEL[k]}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {data.participants
              .filter((p) => p.response === k)
              .map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center gap-2">
                  <CardAvatar card={p.card ?? null} name={p.name} size={24} />
                  {p.name}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function useAnswer(ev: EventView, csrf: string, onChanged: () => void) {
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  async function answer(response: Response) {
    setBusy(true);
    const r = await api(`/api/events/${ev.id}/respond`, csrf, { method: 'POST', json: { response } });
    setBusy(false);
    if (r.ok) fb.success(`Réponse enregistrée : ${RESPONSE_LABEL[response].toLowerCase()}.`);
    else fb.error(r.message);
    onChanged();
  }
  return { busy, answer };
}

/** Places : jauge des présents sur la capacité (ou simple décompte sans limite), plus incertains et absents. */
function PlacesMeter({ ev }: { ev: EventView }) {
  const { present, maybe, absent } = ev.counts;
  const cap = ev.capacity;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm tabular-nums">
        <p>
          <span className="font-display text-2xl">{present}</span>
          <span className="text-dim">
            {' '}
            présent{present > 1 ? 's' : ''}
            {cap !== null ? ` sur ${cap} places` : ''}
          </span>
        </p>
        <p className="text-dim">
          {maybe} incertain{maybe > 1 ? 's' : ''} · {absent} absent{absent > 1 ? 's' : ''}
        </p>
      </div>
      {cap !== null && cap > 0 && (
        <div
          className="h-2 overflow-hidden rounded-full bg-white/10"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={cap}
          aria-valuenow={Math.min(present, cap)}
          aria-label="Places prises"
        >
          <div className="h-2 rounded-full bg-[var(--u)]" style={{ width: `${Math.min(100, (present / cap) * 100)}%` }} />
        </div>
      )}
      {ev.spotsLeft === 0 && <p className="text-xs text-gold">Complet : répondez « Incertain » ou revenez si quelqu’un se désiste.</p>}
    </div>
  );
}

/** Ligne compacte d'une opération à venir : réponse en un geste, détails au besoin. */
function EventRow({
  ev,
  serverNow,
  csrf,
  canRespond,
  onChanged,
}: {
  ev: EventView;
  serverNow: string;
  csrf: string;
  canRespond: boolean;
  onChanged: () => void;
}) {
  const { busy, answer } = useAnswer(ev, csrf, onChanged);
  const [open, setOpen] = useState(false);
  const full = ev.spotsLeft === 0;
  return (
    <li className={`card space-y-3 p-4 ${ev.phase === 'cancelled' ? 'opacity-70' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-medium">
            {ev.title}
            {ev.phase === 'cancelled' && <span className="ml-2 text-sm text-signal">Annulée</span>}
          </h3>
          <p className="text-xs text-dim">
            {formatParis(ev.startsAt)} · {ev.counts.present}
            {ev.capacity !== null ? `/${ev.capacity}` : ''} présent{ev.counts.present > 1 ? 's' : ''}
          </p>
        </div>
        {ev.phase === 'upcoming' && <Countdown startsAt={ev.startsAt} serverNow={serverNow} />}
      </div>
      {ev.canRespond && canRespond && (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Votre réponse pour ${ev.title}`}>
          {RESPONSES.map((k) => (
            <button
              key={k}
              type="button"
              disabled={busy || (k === 'PRESENT' && full && ev.myResponse !== 'PRESENT')}
              aria-pressed={ev.myResponse === k}
              className={`btn !min-h-11 justify-center ${ev.myResponse === k ? 'btn-primary' : ''}`}
              onClick={() => void answer(k)}
            >
              {RESPONSE_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="inline-flex min-h-11 items-center text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Masquer les détails' : 'Détails et participants'}
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/5 pt-3">
          {ev.objective && (
            <p className="text-sm">
              <span className="label mr-2">Objectif</span>
              {ev.objective}
            </p>
          )}
          {ev.description && <p className="whitespace-pre-line text-sm text-dim">{ev.description}</p>}
          <Participants id={ev.id} csrf={csrf} />
        </div>
      )}
    </li>
  );
}

function EventCard({
  ev,
  serverNow,
  csrf,
  canRespond,
  onChanged,
  first,
  canStrategy = false,
}: {
  ev: EventView;
  serverNow: string;
  csrf: string;
  canRespond: boolean;
  onChanged: () => void;
  first: boolean;
  canStrategy?: boolean;
}) {
  const { busy, answer } = useAnswer(ev, csrf, onChanged);
  const [open, setOpen] = useState(first);
  const full = ev.spotsLeft === 0;
  return (
    <article className={`card space-y-4 p-5 ${ev.phase === 'cancelled' ? 'opacity-70' : ''}`} aria-labelledby={`ev-${ev.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`ev-${ev.id}`} className="text-lg font-display font-medium">
            {ev.title}
            {ev.phase === 'cancelled' && <span className="ml-2 text-sm text-signal">Annulée</span>}
            {ev.phase === 'started' && <span className="ml-2 text-sm text-gold">Commencée</span>}
          </h3>
          <p className="mt-0.5 text-sm text-dim">
            {formatParis(ev.startsAt)} (heure de Paris) · {formatDuration(ev.durationMinutes)} · organisée par {ev.organizerName}
          </p>
        </div>
        {ev.phase === 'upcoming' && (
          <div className="text-right">
            <p className="label">Départ dans</p>
            <Countdown startsAt={ev.startsAt} serverNow={serverNow} large={first} />
          </div>
        )}
      </div>
      {ev.objective && (
        <p className="text-sm">
          <span className="label mr-2">Objectif</span>
          {ev.objective}
        </p>
      )}
      {ev.description && <p className="whitespace-pre-line text-sm text-dim">{ev.description}</p>}
      <PlacesMeter ev={ev} />
      {ev.canRespond && canRespond && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2 sm:max-w-md" role="group" aria-label="Votre réponse">
            {RESPONSES.map((k) => (
              <button
                key={k}
                type="button"
                disabled={busy || (k === 'PRESENT' && full && ev.myResponse !== 'PRESENT')}
                aria-pressed={ev.myResponse === k}
                className={`btn !min-h-12 justify-center ${ev.myResponse === k ? 'btn-primary' : ''}`}
                onClick={() => void answer(k)}
              >
                {RESPONSE_LABEL[k]}
              </button>
            ))}
          </div>
          <p className="hint">
            {ev.myResponse
              ? `Votre réponse : ${RESPONSE_LABEL[ev.myResponse].toLowerCase()}. Vous pouvez la changer jusqu’au début.`
              : 'Dites si vous venez. Vous pourrez changer d’avis jusqu’au début.'}
            {full && ev.myResponse !== 'PRESENT' && ' Il n’y a plus de place : répondez « Incertain » ou revenez si quelqu’un se désiste.'}
          </p>
        </div>
      )}
      {ev.phase !== 'upcoming' && ev.myResponse && (
        <p className="text-sm text-dim">Votre réponse : {RESPONSE_LABEL[ev.myResponse].toLowerCase()}.</p>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-white/5 pt-3 text-sm">
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 text-dim hover:text-fg"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="members" className="size-4" /> {open ? 'Masquer les participants' : 'Qui vient ?'}
        </button>
        {canStrategy && ev.phase === 'upcoming' && (
          <a
            href="/strategie?onglet=equipement"
            className="inline-flex min-h-11 items-center text-dim underline-offset-4 hover:text-fg hover:underline"
          >
            Préparer l’équipement
          </a>
        )}
      </div>
      {open && <Participants id={ev.id} csrf={csrf} />}
    </article>
  );
}

export function OperationsView({
  csrfToken,
  canRespond,
  canHistory,
  canStrategy = false,
}: {
  csrfToken: string;
  canRespond: boolean;
  canHistory: boolean;
  canStrategy?: boolean;
}) {
  const [tab, setTab] = useState<'next' | 'history'>('next');
  const [up, setUp] = useState<Upcoming | null>(null);
  const [hist, setHist] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<Upcoming>('/api/events', csrfToken);
    if (r.ok) {
      setUp(r.data);
      setError(null);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (tab === 'history' && !hist)
      void api<History>('/api/events/history', csrfToken).then((r) => (r.ok ? setHist(r.data) : setError(r.message)));
  }, [tab, hist, csrfToken]);

  return (
    <div className="flex flex-col gap-5">
      <details className="order-last text-sm text-dim">
        <summary className="inline-flex py-3 cursor-pointer items-center">Comment ça marche ?</summary>
        <p className="mt-1 max-w-2xl">
          Une <strong className="font-medium text-fg">opération</strong> est un rendez-vous du clan : une date, un objectif et un nombre de
          places. Répondez « Présent », « Incertain » ou « Absent » : les organisateurs savent ainsi sur qui compter. Vous pouvez changer
          d’avis jusqu’au début. Les heures sont celles de Paris.
        </p>
      </details>
      {canHistory && (
        <div className="flex gap-2" role="tablist">
          {(
            [
              ['next', 'À venir'],
              ['history', 'Historique'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={`btn ${tab === k ? 'btn-primary' : ''}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {tab === 'next' &&
        (!up ? (
          !error && <Loading />
        ) : up.events.length === 0 ? (
          <Empty>
            Aucune opération n’est prévue pour le moment. Quand un organisateur en créera une, elle apparaîtra ici et sur Discord, avec un
            compte à rebours.
          </Empty>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-3 lg:col-span-8">
              <h2 className="sec-title">Prochaine opération</h2>
              <EventCard
                ev={up.events[0]!}
                serverNow={up.serverNow}
                csrf={csrfToken}
                canRespond={canRespond}
                onChanged={() => void load()}
                first
                canStrategy={canStrategy}
              />
            </div>
            <aside className="min-w-0 space-y-3 lg:col-span-4" aria-label="Autres opérations à venir">
              <h2 className="sec-title">Ensuite</h2>
              {up.events.length > 1 ? (
                <ul className="space-y-3">
                  {up.events.slice(1).map((e) => (
                    <EventRow
                      key={e.id}
                      ev={e}
                      serverNow={up.serverNow}
                      csrf={csrfToken}
                      canRespond={canRespond}
                      onChanged={() => void load()}
                    />
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-line p-4 text-sm text-dim">
                  Aucune autre opération n’est prévue pour le moment.
                </p>
              )}
            </aside>
          </div>
        ))}
      {tab === 'history' &&
        (!hist ? (
          !error && <Loading />
        ) : (
          <div className="space-y-5">
            <div className="card grid gap-4 p-5 sm:grid-cols-3">
              {(
                [
                  ['Présences annoncées', hist.mine.answeredPresent],
                  ['Présences constatées', hist.mine.attended],
                  ['Absences sans prévenir', hist.mine.noShow],
                ] as const
              ).map(([label, n]) => (
                <div key={label}>
                  <p className="label">{label}</p>
                  <p className="text-2xl font-mono tabular-nums">{n}</p>
                </div>
              ))}
              <p className="hint sm:col-span-3">Votre suivi personnel sur les 90 derniers jours.</p>
            </div>
            {hist.events.length === 0 ? (
              <Empty>Aucune opération passée.</Empty>
            ) : (
              <ul className="space-y-2">
                {hist.events.map((e) => (
                  <li key={e.id} className="card flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                    <span>
                      <span className="font-medium">{e.title}</span>
                      {e.phase === 'cancelled' && <span className="ml-2 text-signal">Annulée</span>}
                      <span className="block text-dim">{formatParis(e.startsAt)}</span>
                    </span>
                    <span className="tabular-nums text-dim">
                      {e.counts.present} présent{e.counts.present > 1 ? 's' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {hist.members && (
              <div className="card overflow-x-auto p-4">
                <p className="label mb-2">Participation des membres (90 jours)</p>
                <table className="w-full text-sm">
                  <thead className="text-left text-dim">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Membre</th>
                      <th className="px-3 font-medium">Annoncées</th>
                      <th className="px-3 font-medium">Constatées</th>
                      <th className="px-3 font-medium">Sans prévenir</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {hist.members.map((m, i) => (
                      <tr key={`${m.name}-${i}`} className="border-t border-line">
                        <td className="py-1.5 pr-3">{m.name}</td>
                        <td className="px-3">{m.answeredPresent}</td>
                        <td className="px-3">{m.attended}</td>
                        <td className="px-3">{m.noShow}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
