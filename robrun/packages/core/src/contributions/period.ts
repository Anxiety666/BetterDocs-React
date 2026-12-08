/**
 * Périodes du classement. Les limites de semaine (lundi 00:00) et de mois (1er 00:00) sont calculées dans le fuseau du clan
 * (`CLAN_TIMEZONE`), pas en UTC : un don fait le dimanche à 23 h 30 à Paris appartient à la semaine qui se termine.
 * Les bornes sont [from, to[ (début inclus, fin exclue).
 */
export const CLAN_TIMEZONE = 'Europe/Paris';

export const PERIOD_KINDS = ['all', 'today', 'week', 'month', 'custom'] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

export interface ResolvedPeriod {
  kind: PeriodKind;
  from: Date | null;
  to: Date | null;
}

interface Parts {
  y: number;
  m: number;
  d: number;
  weekday: number; // 0 = dimanche … 6 = samedi
}

export function zonedParts(at: Date, tz: string): Parts {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' });
  const get = (type: string) => f.formatToParts(at).find((p) => p.type === type)?.value ?? '';
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return { y: Number(get('year')), m: Number(get('month')), d: Number(get('day')), weekday: weekdays.indexOf(get('weekday')) };
}

/** Décalage (ms) du fuseau par rapport à UTC à l'instant `utcMs`. */
function offsetMs(utcMs: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const parts = f.formatToParts(new Date(utcMs));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instant UTC de minuit (heure locale du fuseau) le jour y-m-d ; gère les changements d'heure. */
export function zonedMidnight(y: number, m: number, d: number, tz: string = CLAN_TIMEZONE): Date {
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  let t = guess - offsetMs(guess, tz);
  t = guess - offsetMs(t, tz); // deuxième passe : l'offset peut différer de l'autre côté d'un changement d'heure
  return new Date(t);
}

function addDays(y: number, m: number, d: number, days: number): { y: number; m: number; d: number } {
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** Aujourd'hui : de minuit (heure du clan) à minuit suivant. */
export function todayRange(now: Date, tz: string = CLAN_TIMEZONE): { from: Date; to: Date } {
  const p = zonedParts(now, tz);
  const next = addDays(p.y, p.m, p.d, 1);
  return { from: zonedMidnight(p.y, p.m, p.d, tz), to: zonedMidnight(next.y, next.m, next.d, tz) };
}

export function weekRange(now: Date, tz: string = CLAN_TIMEZONE): { from: Date; to: Date } {
  const p = zonedParts(now, tz);
  const sinceMonday = (p.weekday + 6) % 7;
  const start = addDays(p.y, p.m, p.d, -sinceMonday);
  const end = addDays(start.y, start.m, start.d, 7);
  return { from: zonedMidnight(start.y, start.m, start.d, tz), to: zonedMidnight(end.y, end.m, end.d, tz) };
}

export function monthRange(now: Date, tz: string = CLAN_TIMEZONE): { from: Date; to: Date } {
  const p = zonedParts(now, tz);
  const next = p.m === 12 ? { y: p.y + 1, m: 1 } : { y: p.y, m: p.m + 1 };
  return { from: zonedMidnight(p.y, p.m, 1, tz), to: zonedMidnight(next.y, next.m, 1, tz) };
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MAX_CUSTOM_RANGE_DAYS = 3660;

/** Jour calendaire valide `AAAA-MM-JJ` (refuse le 31 février) -> composants, sinon null. */
export function parseDay(value: string): { y: number; m: number; d: number } | null {
  const m = DAY.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d || y < 2000 || y > 2200) return null;
  return { y, m: mo, d };
}

export type PeriodResult = { ok: true; period: ResolvedPeriod } | { ok: false; message: string };

/**
 * Résout la période demandée. `custom` : `from` et `to` sont des jours AAAA-MM-JJ du fuseau du clan, `to` INCLUS ;
 * l'un des deux peut manquer (période ouverte). `from` ne peut pas suivre `to`.
 */
export function resolvePeriod(p: { kind: PeriodKind; from?: string | undefined; to?: string | undefined; now: Date }): PeriodResult {
  switch (p.kind) {
    case 'all':
      return { ok: true, period: { kind: 'all', from: null, to: null } };
    case 'today':
      return { ok: true, period: { kind: 'today', ...todayRange(p.now) } };
    case 'week':
      return { ok: true, period: { kind: 'week', ...weekRange(p.now) } };
    case 'month':
      return { ok: true, period: { kind: 'month', ...monthRange(p.now) } };
    case 'custom': {
      const f = p.from ? parseDay(p.from) : null;
      const t = p.to ? parseDay(p.to) : null;
      if ((p.from && !f) || (p.to && !t)) return { ok: false, message: 'Dates invalides (format AAAA-MM-JJ).' };
      if (!f && !t) return { ok: false, message: 'Indiquez au moins une date de début ou de fin.' };
      const from = f ? zonedMidnight(f.y, f.m, f.d) : null;
      const end = t ? addDays(t.y, t.m, t.d, 1) : null;
      const to = end ? zonedMidnight(end.y, end.m, end.d) : null;
      if (from && to && from >= to) return { ok: false, message: 'La date de début doit précéder la date de fin.' };
      if (from && to && (to.getTime() - from.getTime()) / 86_400_000 > MAX_CUSTOM_RANGE_DAYS) {
        return { ok: false, message: 'La période est trop longue (10 ans au maximum).' };
      }
      return { ok: true, period: { kind: 'custom', from, to } };
    }
  }
}
