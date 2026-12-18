/**
 * Calendrier du centre de commandement : fonctions PURES (aucun accès base), fuseau Europe/Paris, heure d'été/hiver gérée par `Intl`.
 * Importable par le navigateur via le sous-chemin `@robrun/core/src/command/calendar` (sans Prisma).
 */
import { parisMidnight } from '../progression/catalog';
import { parseParisLocal, toParisLocal } from '../events/time';

export type CalendarView = 'day' | 'week' | 'month' | 'agenda';
export const CALENDAR_VIEWS: readonly CalendarView[] = ['day', 'week', 'month', 'agenda'];

export interface CalendarRange {
  view: CalendarView;
  /** Début inclus (minuit de Paris). */
  from: Date;
  /** Fin exclue. */
  to: Date;
  /** Jours civils de Paris couverts (clé AAAA-MM-JJ), dans l'ordre. */
  days: string[];
}

const FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
function parisParts(d: Date): { y: number; m: number; d: number; h: number; mi: number } {
  const o: Record<string, number> = {};
  for (const x of FMT.formatToParts(d)) if (x.type !== 'literal') o[x.type] = Number(x.value);
  return { y: o.year!, m: o.month!, d: o.day!, h: o.hour!, mi: o.minute! };
}
const z = (n: number, w = 2): string => String(n).padStart(w, '0');
export const dayKeyOf = (d: Date): string => {
  const p = parisParts(d);
  return `${p.y}-${z(p.m)}-${z(p.d)}`;
};
const addDays = (y: number, m: number, d: number, n: number): { y: number; m: number; d: number } => {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
const midnightOf = (c: { y: number; m: number; d: number }): Date => parisMidnight(c.y, c.m, c.d);
const keyOfCivil = (c: { y: number; m: number; d: number }): string => `${c.y}-${z(c.m)}-${z(c.d)}`;

/** Plage de dates d'une vue autour d'un instant (semaine = lundi → dimanche ; mois = grille complète lundi → dimanche ; agenda = 30 jours). */
export function rangeFor(view: CalendarView, anchor: Date): CalendarRange {
  const p = parisParts(anchor);
  let start = { y: p.y, m: p.m, d: p.d };
  let count = 1;
  if (view === 'week' || view === 'month') {
    const dow = (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7;
    if (view === 'week') {
      start = addDays(p.y, p.m, p.d, -dow);
      count = 7;
    } else {
      const first = { y: p.y, m: p.m, d: 1 };
      const fdow = (new Date(Date.UTC(first.y, first.m - 1, 1)).getUTCDay() + 6) % 7;
      start = addDays(first.y, first.m, 1, -fdow);
      const daysInMonth = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
      count = Math.ceil((fdow + daysInMonth) / 7) * 7;
    }
  } else if (view === 'agenda') count = 30;
  const days: string[] = [];
  for (let i = 0; i < count; i++) days.push(keyOfCivil(addDays(start.y, start.m, start.d, i)));
  const end = addDays(start.y, start.m, start.d, count);
  return { view, from: midnightOf(start), to: midnightOf(end), days };
}

/** Déplace l'ancre d'une vue (précédent / suivant) : jour, semaine, mois civil, 30 jours. */
export function shiftAnchor(view: CalendarView, anchor: Date, direction: -1 | 1): Date {
  const p = parisParts(anchor);
  if (view === 'month') {
    const t = new Date(Date.UTC(p.y, p.m - 1 + direction, 1));
    const dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return parisMidnight(t.getUTCFullYear(), t.getUTCMonth() + 1, Math.min(p.d, dim));
  }
  const step = view === 'day' ? 1 : view === 'week' ? 7 : 30;
  return midnightOf(addDays(p.y, p.m, p.d, direction * step));
}

export interface TimedItem {
  id: string;
  startsAt: Date;
  endsAt: Date;
}
/** Paires d'éléments qui se chevauchent (début < fin de l'autre ; deux plages qui se touchent exactement ne sont PAS en conflit). */
export function detectConflicts<T extends TimedItem>(items: readonly T[]): { a: string; b: string }[] {
  const sorted = [...items].sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime() || x.id.localeCompare(y.id));
  const out: { a: string; b: string }[] = [];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[j]!.startsAt.getTime() >= sorted[i]!.endsAt.getTime()) break;
      out.push({ a: sorted[i]!.id, b: sorted[j]!.id });
    }
  }
  return out;
}

export type Recurrence = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export const RECURRENCES: readonly Recurrence[] = ['WEEKLY', 'BIWEEKLY', 'MONTHLY'];
export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  WEEKLY: 'Chaque semaine',
  BIWEEKLY: 'Toutes les deux semaines',
  MONTHLY: 'Chaque mois',
};

export interface RecurrenceResult {
  dates: Date[];
  /** Occurrences ignorées : heure locale inexistante/ambiguë (passage d'heure) ou jour absent du mois. */
  skipped: { index: number; reason: string }[];
}
/**
 * Occurrences suivantes d'une série, à la MÊME heure locale de Paris (le décalage UTC change au passage d'heure, l'heure affichée non).
 * Une heure locale inexistante ou ambiguë est signalée et ignorée, jamais décalée en silence.
 */
export function recurrenceDates(start: Date, rule: Recurrence, count: number): RecurrenceResult {
  const p = parisParts(start);
  const dates: Date[] = [];
  const skipped: { index: number; reason: string }[] = [];
  for (let i = 1; i <= count; i++) {
    const c =
      rule === 'MONTHLY'
        ? (() => {
            const t = new Date(Date.UTC(p.y, p.m - 1 + i, 1));
            const dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
            return p.d > dim ? null : { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: p.d };
          })()
        : addDays(p.y, p.m, p.d, i * (rule === 'WEEKLY' ? 7 : 14));
    if (!c) {
      skipped.push({ index: i, reason: 'Ce jour n’existe pas dans ce mois.' });
      continue;
    }
    const r = parseParisLocal(`${keyOfCivil(c)}T${z(p.h)}:${z(p.mi)}`);
    if (r.ok) dates.push(r.date);
    else skipped.push({ index: i, reason: r.message });
  }
  return { dates, skipped };
}

// --------------------------------------------------------------------------------------------------------------------- ICS (RFC 5545)
export interface IcsEvent {
  id: string;
  title: string;
  description?: string;
  startsAt: Date;
  endsAt: Date;
  cancelled?: boolean;
  /** URL du site vers l'opération (facultative). */
  url?: string | null;
}
const icsDate = (d: Date): string =>
  `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}T${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}Z`;
const icsText = (s: string): string =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
/** Pliage des lignes à 75 octets (RFC 5545 §3.1) sans couper un caractère multi-octets. */
export function foldIcsLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      parts.push(cur);
      cur = ch;
      curBytes = b;
      limit = 74; // la continuation commence par une espace
    } else {
      cur += ch;
      curBytes += b;
    }
  }
  parts.push(cur);
  return parts.join('\r\n ');
}
/** Fichier .ics (aucun service externe) : instants en UTC, une alarme 60 minutes avant, annulation signalée. */
export function buildIcs(events: readonly IcsEvent[], now: Date, calendarName = 'Opérations du clan'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EL ZOBIUM//Command Center//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(calendarName)}`,
    'X-WR-TIMEZONE:Europe/Paris',
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@el-zobium`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(e.startsAt)}`,
      `DTEND:${icsDate(e.endsAt)}`,
      `SUMMARY:${icsText(e.title)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push(`STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`);
    if (!e.cancelled) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', 'TRIGGER:-PT60M', 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export { toParisLocal };
