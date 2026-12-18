'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { OPERATION_KINDS, KIND_LABEL } from '@robrun/core/src/command/templates';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { OpLink, fmtShortDay, fmtTime, useGet } from './command-shared';

interface Item {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  cancelled: boolean;
  kind: string;
  kindLabel: string;
  lifecycleLabel: string | null;
  present: number;
  capacity: number | null;
  myResponse: string | null;
  isWipe: boolean;
  myConflicts: string[];
  overlaps: string[];
}
interface CalendarData {
  serverNow: string;
  range: { view: string; from: string; to: string; days: string[] };
  items: Item[];
}
const VIEWS = [
  { id: 'day', label: 'Jour' },
  { id: 'week', label: 'Semaine' },
  { id: 'month', label: 'Mois' },
  { id: 'agenda', label: 'Agenda' },
] as const;
const dayKey = (iso: string) =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

function shift(date: string, view: string, dir: -1 | 1): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  if (view === 'month') {
    const t = new Date(Date.UTC(y, m - 1 + dir, 1));
    const dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, dim))).toISOString().slice(0, 10);
  }
  const step = view === 'day' ? 1 : view === 'week' ? 7 : 30;
  return new Date(Date.UTC(y, m - 1, d + dir * step)).toISOString().slice(0, 10);
}

export function CommandCalendar({ canCreate }: { canCreate: boolean }) {
  const [view, setView] = useState<(typeof VIEWS)[number]['id']>('week');
  const [date, setDate] = useState<string>('');
  const [kinds, setKinds] = useState<Set<string>>(new Set());
  const url = `/api/command/calendar?view=${view}${date ? `&date=${date}` : ''}`;
  const { data, error, loading, reload } = useGet<CalendarData>(url);
  const anchor = date || (data ? dayKey(data.serverNow) : '');

  const visible = useMemo(() => (data?.items ?? []).filter((i) => kinds.size === 0 || kinds.has(i.kind)), [data, kinds]);
  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of visible) {
      const k = dayKey(i.startsAt);
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return m;
  }, [visible]);
  const today = data ? dayKey(data.serverNow) : '';
  const monthRef = anchor.slice(0, 7);

  const toggle = (k: string) =>
    setKinds((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <section className="space-y-4" aria-label="Calendrier des opérations">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Affichage" className="inline-flex overflow-hidden rounded-lg border border-line">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`px-3 py-1.5 text-sm ${view === v.id ? 'bg-[var(--u-soft)] text-[var(--u)]' : 'text-dim hover:text-ink'}`}
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="inline-flex gap-1" role="group" aria-label="Navigation">
          <button
            type="button"
            className="btn-quiet btn !py-1.5"
            onClick={() => anchor && setDate(shift(anchor, view, -1))}
            aria-label="Période précédente"
          >
            ‹
          </button>
          <button type="button" className="btn-quiet btn !py-1.5" onClick={() => setDate('')}>
            Aujourd’hui
          </button>
          <button
            type="button"
            className="btn-quiet btn !py-1.5"
            onClick={() => anchor && setDate(shift(anchor, view, 1))}
            aria-label="Période suivante"
          >
            ›
          </button>
        </div>
        <label className="flex items-center gap-2 whitespace-nowrap text-sm text-dim">
          Aller au
          <input
            type="date"
            className="input !py-1.5"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Aller à une date"
          />
        </label>
        <a href="/api/command/ics" className="btn-quiet btn !py-1.5 ml-auto" download>
          Exporter (.ics)
        </a>
        {canCreate && (
          <Link href="/admin/operations" className="btn !py-1.5">
            Planifier
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par type">
        {OPERATION_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kinds.has(k)}
            onClick={() => toggle(k)}
            className="cc-pill"
            data-tone={kinds.has(k) ? 'live' : undefined}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
        {kinds.size > 0 && (
          <button type="button" className="text-xs text-dim underline" onClick={() => setKinds(new Set())}>
            Tout afficher
          </button>
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void reload()} />}
      {loading && !data && <Loading />}
      {data && (
        <>
          <p className="text-xs text-dim">
            Heures de Paris. Une pastille « conflit » signale deux opérations auxquelles vous êtes inscrit qui se chevauchent.
          </p>
          {view === 'month' && (
            <div className="cc-cal cc-cal-month" style={{ gridTemplateColumns: 'repeat(7, minmax(0,1fr))' }}>
              {WEEKDAYS.map((w) => (
                <div key={w} className="cc-cal-head px-2 py-1 text-xs text-dim">
                  {w}
                </div>
              ))}
              {data.range.days.map((d) => (
                <div
                  key={d}
                  className="cc-cal-day"
                  data-today={d === today ? '1' : undefined}
                  data-out={d.slice(0, 7) !== monthRef ? '1' : undefined}
                >
                  <p className="text-xs text-dim">{Number(d.slice(8))}</p>
                  <ul className="mt-1 space-y-1">
                    {(byDay.get(d) ?? []).slice(0, 3).map((i) => (
                      <li key={i.id}>
                        <OpLink
                          id={i.id}
                          className={`block truncate rounded px-1.5 py-0.5 text-xs ${i.cancelled ? 'text-dim line-through' : 'bg-[var(--u-soft)] hover:text-[var(--u)]'}`}
                        >
                          {fmtTime(i.startsAt)} {i.title}
                        </OpLink>
                      </li>
                    ))}
                    {(byDay.get(d)?.length ?? 0) > 3 && <li className="text-xs text-dim">+{(byDay.get(d)?.length ?? 0) - 3}</li>}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {
            <div className={view === 'month' ? 'cc-compact-only space-y-3' : 'space-y-3'}>
              {data.range.days
                .filter((d) => view !== 'agenda' || (byDay.get(d)?.length ?? 0) > 0)
                .map((d) => {
                  const list = byDay.get(d) ?? [];
                  if (view === 'month' && list.length === 0) return null;
                  return (
                    <div
                      key={d}
                      className={`card ${list.length === 0 ? 'flex items-baseline justify-between px-3 py-2' : 'p-3'}`}
                      data-today={d === today ? '1' : undefined}
                    >
                      <h3 className={`text-sm font-medium ${d === today ? 'text-[var(--u)]' : ''}`}>{fmtShortDay(`${d}T12:00:00Z`)}</h3>
                      {list.length === 0 ? (
                        <p className="text-xs text-dim">Rien de prévu</p>
                      ) : (
                        <ul className="mt-2 space-y-2">
                          {list.map((i) => (
                            <li key={i.id}>
                              <OpLink id={i.id} className="cc-op block">
                                <span className="flex flex-wrap items-baseline justify-between gap-2">
                                  <span className={i.cancelled ? 'line-through text-dim' : 'font-medium'}>{i.title}</span>
                                  <span className="text-xs text-dim tabular-nums">
                                    {fmtTime(i.startsAt)} – {fmtTime(i.endsAt)}
                                  </span>
                                </span>
                                <span className="mt-1.5 flex flex-wrap gap-1.5">
                                  <span className="cc-pill">{i.kindLabel}</span>
                                  {i.lifecycleLabel && <span className="cc-pill">{i.lifecycleLabel}</span>}
                                  <span className="cc-pill">
                                    {i.present}
                                    {i.capacity ? ` / ${i.capacity}` : ''} inscrit{i.present > 1 ? 's' : ''}
                                  </span>
                                  {i.myResponse === 'PRESENT' && (
                                    <span className="cc-pill" data-tone="ready">
                                      Inscrit
                                    </span>
                                  )}
                                  {i.cancelled && (
                                    <span className="cc-pill" data-tone="low">
                                      Annulée
                                    </span>
                                  )}
                                  {i.myConflicts.length > 0 && (
                                    <span className="cc-pill" data-tone="low">
                                      Conflit avec vos autres inscriptions
                                    </span>
                                  )}
                                  {i.myConflicts.length === 0 && i.overlaps.length > 0 && (
                                    <span className="cc-pill" data-tone="partial">
                                      Chevauche {i.overlaps.length} opération{i.overlaps.length > 1 ? 's' : ''}
                                    </span>
                                  )}
                                </span>
                              </OpLink>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              {visible.length === 0 && <Empty>Aucune opération sur cette période{kinds.size ? ' pour ces types' : ''}.</Empty>}
            </div>
          }
        </>
      )}
    </section>
  );
}
