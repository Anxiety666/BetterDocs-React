import { CLAN_TIMEZONE, zonedMidnight, zonedParts } from '../contributions/period';
import type { ScheduleKind } from './constants';

const MIN = 60_000;
const DAY_MS = 24 * 60 * MIN;

/** « HH:MM » → minutes depuis minuit ; null si invalide. */
export function parseTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export interface ScheduleParams {
  time?: unknown;
  weekday?: unknown;
  /** Jour du mois (1 à 28 : existe dans tous les mois). */
  monthday?: unknown;
  everyMinutes?: unknown;
}

function addDays(y: number, m: number, d: number, days: number) {
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/**
 * Dernière occurrence prévue ≤ `now` (heure de Paris, changements d'heure gérés par `zonedMidnight`).
 * Retourne null si les paramètres sont invalides. L'occurrence est un instant UTC stable : il sert à la clé d'exécution.
 */
export function latestOccurrence(kind: ScheduleKind, p: ScheduleParams, now: Date, tz: string = CLAN_TIMEZONE): Date | null {
  if (kind === 'interval') {
    const every = Number(p.everyMinutes);
    if (!Number.isInteger(every) || every < 1 || every > 1440) return null;
    const step = every * MIN;
    return new Date(Math.floor(now.getTime() / step) * step);
  }
  const minutes = parseTime(p.time);
  if (minutes === null) return null;
  const weekday = Number(p.weekday);
  if (kind === 'weekly' && !(Number.isInteger(weekday) && weekday >= 1 && weekday <= 7)) return null;
  const monthday = Number(p.monthday);
  if (kind === 'monthly' && !(Number.isInteger(monthday) && monthday >= 1 && monthday <= 28)) return null;
  const today = zonedParts(now, tz);
  for (let back = 0; back <= (kind === 'monthly' ? 62 : 8); back++) {
    const day = addDays(today.y, today.m, today.d, -back);
    if (kind === 'weekly') {
      const wd = new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay() || 7; // 1 = lundi … 7 = dimanche
      if (wd !== weekday) continue;
    }
    if (kind === 'monthly' && day.d !== monthday) continue;
    const at = new Date(zonedMidnight(day.y, day.m, day.d, tz).getTime() + minutes * MIN);
    if (at.getTime() <= now.getTime()) return at;
  }
  return null;
}

/** Prochaine occurrence strictement > `now`. */
export function nextOccurrence(kind: ScheduleKind, p: ScheduleParams, now: Date, tz: string = CLAN_TIMEZONE): Date | null {
  if (kind === 'interval') {
    const last = latestOccurrence(kind, p, now, tz);
    return last ? new Date(last.getTime() + Number(p.everyMinutes) * MIN) : null;
  }
  const minutes = parseTime(p.time);
  if (minutes === null) return null;
  const today = zonedParts(now, tz);
  for (let ahead = 0; ahead <= (kind === 'monthly' ? 62 : 8); ahead++) {
    const day = addDays(today.y, today.m, today.d, ahead);
    if (kind === 'weekly') {
      const wd = new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay() || 7;
      if (wd !== Number(p.weekday)) continue;
    }
    if (kind === 'monthly' && day.d !== Number(p.monthday)) continue;
    const at = new Date(zonedMidnight(day.y, day.m, day.d, tz).getTime() + minutes * MIN);
    if (at.getTime() > now.getTime()) return at;
  }
  return null;
}

/** Clé d'exécution unique et stable d'une occurrence (idempotence : la base refuse un doublon). */
export function runKeyFor(automationKey: string, occurrence: Date): string {
  return `${automationKey}:${occurrence.toISOString()}`;
}

export const MS = { MIN, DAY: DAY_MS };
