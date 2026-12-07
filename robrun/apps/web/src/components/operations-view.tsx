'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';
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
                <li key={`${p.name}-${i}`}>{p.name}</li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function EventCard({
  ev,
  serverNow,
  csrf,
  canRespond,
  onChanged,
  first,
}: {
  ev: EventView;
  serverNow: string;
  csrf: string;
  canRespond: boolean;
  onChanged: () => void;
  first: boolean;
}) {
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const full = ev.spotsLeft === 0;
  async function answer(response: Response) {
    setBusy(true);
    const r = await api(`/api/events/${ev.id}/respond`, csrf, { method: 'POST', json: { response } });
    setBusy(false);
    if (r.ok) {
      fb.success(`Réponse enregistrée : ${RESPONSE_LABEL[response].toLowerCase()}.`);
    } else fb.error(r.message);
    onChanged();
  }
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
      <p className="text-sm tabular-nums text-dim">
        {ev.counts.present} présent{ev.counts.present > 1 ? 's' : ''} · {ev.counts.maybe} incertain{ev.counts.maybe > 1 ? 's' : ''} ·{' '}
        {ev.counts.absent} absent
        {ev.counts.absent > 1 ? 's' : ''}
        {ev.capacity !== null && ` · ${ev.counts.present}/${ev.capacity} places prises`}
      </p>
      {ev.canRespond && canRespond && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Votre réponse">
            {RESPONSES.map((k) => (
              <button
                key={k}
                type="button"
                disabled={busy || (k === 'PRESENT' && full && ev.myResponse !== 'PRESENT')}
                aria-pressed={ev.myResponse === k}
                className={`btn ${ev.myResponse === k ? 'btn-primary' : ''}`}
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
      <button type="button" className="btn !py-1.5" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="members" className="size-4" /> {open ? 'Masquer les participants' : 'Qui vient ?'}
      </button>
      {open && <Participants id={ev.id} csrf={csrf} />}
    </article>
  );
}

export function OperationsView({ csrfToken, canRespond, canHistory }: { csrfToken: string; canRespond: boolean; canHistory: boolean }) {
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
    <div className="space-y-5">
      <div className="card p-4 text-sm text-dim">
        <p>
          Une <strong className="font-medium text-fg">opération</strong> est un rendez-vous du clan : une date, un objectif et un nombre de
          places. Répondez « Présent », « Incertain » ou « Absent » : les organisateurs savent ainsi sur qui compter. Les heures sont celles
          de Paris.
        </p>
      </div>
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
          <div className="space-y-4">
            {up.events.map((e, i) => (
              <EventCard
                key={e.id}
                ev={e}
                serverNow={up.serverNow}
                csrf={csrfToken}
                canRespond={canRespond}
                onChanged={() => void load()}
                first={i === 0}
              />
            ))}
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
