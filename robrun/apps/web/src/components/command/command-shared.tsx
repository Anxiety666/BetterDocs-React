'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client-api';
import { KIND_LABEL, READINESS_LABEL, type ReadinessState } from '@robrun/core/src/command/templates';

/** Miroir JSON des DTO du cœur (les dates arrivent en chaînes ISO). */
export interface Card {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  kind: string;
  kindLabel: string;
  lifecycle: string | null;
  lifecycleLabel: string | null;
  difficulty: string | null;
  capacity: number | null;
  present: number;
  myResponse: string | null;
  readiness: { score: number | null; state: ReadinessState } | null;
  inProgress: boolean;
}
export interface Decision {
  code: string;
  label: string;
  eventId?: string;
  missionId?: string;
}
export interface Overview {
  now: string;
  operations: Card[];
  myMissions: { id: string; title: string; status: string; priority: string; dueAt: string | null; overdue: boolean }[];
  myDeclared: { weekly: number; hasPreference: boolean };
  mySquads: { id: string; name: string }[];
  nextWipe: { eventId: string; startsAt: string; serverName: string | null; present: number } | null;
  decisions: Decision[];
  declaredMembers: number | null;
  counts: { open: number; missionsOpen: number };
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
const shortDayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
export const fmtDay = (iso: string) => dayFmt.format(new Date(iso));
export const fmtShortDay = (iso: string) => shortDayFmt.format(new Date(iso));
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso));
export const fmtWhen = (iso: string) => `${fmtShortDay(iso)} à ${fmtTime(iso)}`;

export const kindLabel = (k: string): string => (k in KIND_LABEL ? KIND_LABEL[k as keyof typeof KIND_LABEL] : 'Autre');

/** Horloge locale rafraîchie à la minute : les comptes à rebours restent justes sans surcharge. */
export function useNow(initialIso?: string): number {
  const [now, setNow] = useState(() => (initialIso ? new Date(initialIso).getTime() : 0));
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return now;
}

export function countdownParts(ms: number): { d: number; h: number; m: number } {
  const total = Math.max(0, Math.floor(ms / 60_000));
  return { d: Math.floor(total / 1440), h: Math.floor((total % 1440) / 60), m: total % 60 };
}

export function Countdown({ to, now }: { to: string; now: number }) {
  const ms = new Date(to).getTime() - now;
  if (now === 0) return <span className="cc-count text-3xl">—</span>;
  if (ms <= 0) return <span className="cc-count text-3xl text-[var(--u)]">En cours</span>;
  const { d, h, m } = countdownParts(ms);
  const unit = (v: number, l: string) => (
    <span className="inline-flex items-baseline gap-1">
      <span className="cc-count text-4xl">{String(v).padStart(2, '0')}</span>
      <span className="text-xs text-dim">{l}</span>
    </span>
  );
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1" aria-label={`Départ dans ${d} jours ${h} heures ${m} minutes`}>
      {d > 0 && unit(d, 'j')}
      {unit(h, 'h')}
      {unit(m, 'min')}
    </span>
  );
}

const READY_TONE: Record<ReadinessState, string> = { unknown: '', low: 'low', partial: 'partial', ready: 'ready' };
export function ReadinessPill({ r }: { r: { score: number | null; state: ReadinessState } | null }) {
  if (!r) return null;
  return (
    <span
      className="cc-pill"
      data-tone={READY_TONE[r.state]}
      title="Préparation calculée d’après les cases cochées, l’équipement déclaré et les participants retenus."
    >
      <span aria-hidden="true">●</span>
      {READINESS_LABEL[r.state]}
      {r.score !== null && <span className="tabular-nums">{r.score} %</span>}
    </span>
  );
}

export function useGet<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ url: string | null; tick: number }>({ url: null, tick: -1 });
  useEffect(() => {
    if (!url) return;
    let alive = true;
    void api<T>(url, '').then((r) => {
      if (!alive) return;
      if (r.ok) {
        setData(r.data);
        setError(null);
      } else setError(r.message);
      setDone({ url, tick });
    });
    return () => {
      alive = false;
    };
  }, [url, tick]);
  const reload = useCallback(() => {
    setTick((n) => n + 1);
    return Promise.resolve();
  }, []);
  const loading = Boolean(url) && (done.url !== url || done.tick !== tick);
  return { data, error, loading, reload };
}

export function OpLink({
  id,
  children,
  className,
  state,
  live,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
  state?: string;
  live?: boolean;
}) {
  return (
    <Link href={`/commandement/operations/${id}`} className={className} data-state={state} data-live={live ? '1' : undefined}>
      {children}
    </Link>
  );
}

export const TABS = [
  { id: 'centre', label: 'Centre' },
  { id: 'preparation', label: 'Ma préparation' },
  { id: 'calendrier', label: 'Calendrier' },
  { id: 'disponibilites', label: 'Disponibilités' },
  { id: 'escouades', label: 'Escouades' },
  { id: 'missions', label: 'Missions' },
  { id: 'wipe', label: 'Préparation du Wipe' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

/** Sélecteur de membres du serveur (droits : `events.update` + `members.view`, vérifiés par l'API). */
export function MemberPicker({
  onPick,
  exclude = [],
  label = 'Ajouter un membre',
}: {
  onPick: (m: { id: string; name: string }) => void;
  exclude?: string[];
  label?: string;
}) {
  const [q, setQ] = useState('');
  const url = q.trim().length >= 2 ? `/api/command/members?q=${encodeURIComponent(q.trim())}` : null;
  const { data, error } = useGet<{ members: { id: string; name: string }[] }>(url);
  return (
    <div className="space-y-1">
      <label className="block text-xs text-dim">
        {label}
        <input
          className="input mt-1 block w-full"
          value={q}
          placeholder="Tapez au moins 2 lettres"
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {error && <p className="text-xs text-signal">{error}</p>}
      {data && (
        <ul className="max-h-40 overflow-auto rounded-lg border border-line">
          {data.members
            .filter((m) => !exclude.includes(m.id))
            .map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-[var(--u-soft)]"
                  onClick={() => {
                    onPick(m);
                    setQ('');
                  }}
                >
                  {m.name}
                </button>
              </li>
            ))}
          {data.members.filter((m) => !exclude.includes(m.id)).length === 0 && (
            <li className="px-3 py-2 text-sm text-dim">Aucun résultat.</li>
          )}
        </ul>
      )}
    </div>
  );
}
