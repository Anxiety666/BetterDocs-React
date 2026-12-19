'use client';

import { useEffect, useState } from 'react';
import type { CardLite } from '@robrun/core/src/identity/view';

export type Response = 'PRESENT' | 'MAYBE' | 'ABSENT';
export interface EventView {
  id: string;
  title: string;
  description: string;
  objective: string;
  startsAt: string;
  endsAt: string | null;
  durationMinutes: number | null;
  capacity: number | null;
  spotsLeft: number | null;
  status: 'OPEN' | 'CANCELLED';
  phase: 'upcoming' | 'started' | 'past' | 'cancelled';
  organizerName: string;
  version: number;
  roleIds: string[];
  counts: { present: number; absent: number; maybe: number };
  myResponse: Response | null;
  myAttendance: 'ATTENDED' | 'NO_SHOW' | null;
  canManage: boolean;
  canRespond: boolean;
  reminderOffsets: number[];
  discord: { status: string; lastError: string | null; messageUrl: string | null } | null;
}
export interface ParticipantView {
  name: string;
  response: Response;
  attendance: 'ATTENDED' | 'NO_SHOW' | null;
  memberId?: string;
  card?: CardLite;
}

export const RESPONSE_LABEL: Record<Response, string> = { PRESENT: 'Présent', MAYBE: 'Incertain', ABSENT: 'Absent' };
export const REMINDER_LABEL: Record<number, string> = {
  1440: '24 heures avant',
  180: '3 heures avant',
  60: '1 heure avant',
  15: '15 minutes avant',
};
export const REMINDER_OFFSETS = [1440, 180, 60, 15];

const PARIS = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});
/** Date et heure de Paris, quel que soit le fuseau du navigateur (l'heure du clan est celle de Paris). */
export const formatParis = (iso: string): string => PARIS.format(new Date(iso)).replace(' à ', ' à ');

export function formatDuration(minutes: number | null): string {
  const m = minutes ?? 120;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`) : `${r} min`;
}

/**
 * Compte à rebours calculé sur l'instant ABSOLU (UTC), corrigé du décalage entre l'horloge du serveur et celle de l'appareil :
 * un changement d'heure ou une horloge fausse ne le décale pas.
 */
export function Countdown({ startsAt, serverNow, large = false }: { startsAt: string; serverNow: string; large?: boolean }) {
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [offset]);
  if (now === null) return <span className="tabular-nums text-dim">…</span>;
  const ms = new Date(startsAt).getTime() - now;
  if (ms <= 0) return <span className="text-gold">En cours ou terminée</span>;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts: [number, string][] =
    d > 0
      ? [
          [d, 'j'],
          [h, 'h'],
          [m, 'min'],
        ]
      : [
          [h, 'h'],
          [m, 'min'],
          [sec, 's'],
        ];
  return (
    <span className={`font-mono tabular-nums ${large ? 'text-2xl' : 'text-sm'}`} role="timer" aria-label="Temps restant avant le début">
      {parts.map(([v, u]) => (
        <span key={u} className="mr-2">
          {String(v).padStart(2, '0')}
          <span className="ml-0.5 text-xs text-dim">{u}</span>
        </span>
      ))}
    </span>
  );
}
