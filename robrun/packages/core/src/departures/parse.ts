import { parseParisLocal, toParisLocal } from '../events/time';

export type DepartureTimeParse = { ok: true; date: Date } | { ok: false; message: string };

/** « JJ/MM/AAAA » (ou JJ-MM-AAAA, JJ.MM.AAAA) -> `AAAA-MM-JJ`. */
export function parseFrenchDate(text: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
  return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : null;
}

/** « HH:MM », « 21h », « 21h30 » -> `HH:MM`. */
export function parseFrenchTime(text: string): string | null {
  const m = /^(\d{1,2})\s*(?:[:hH]\s*(\d{2})?)$/.exec(text.trim());
  if (!m) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}`;
}

/**
 * Date et heure saisies à la française, heure de Paris. Pour une modification, l'élément absent est repris du départ actuel.
 * Les heures inexistantes ou ambiguës (changement d'heure) sont refusées avec un message clair.
 */
export function parseDepartureDateTime(date: string | null, time: string | null, current: Date | null): DepartureTimeParse {
  const base = current ? toParisLocal(current) : null;
  const d = date === null ? (base?.slice(0, 10) ?? null) : parseFrenchDate(date);
  const t = time === null ? (base?.slice(11) ?? null) : parseFrenchTime(time);
  if (d === null) return { ok: false, message: 'Date invalide : utilisez le format JJ/MM/AAAA (par exemple 14/12/2026).' };
  if (t === null) return { ok: false, message: 'Heure invalide : utilisez le format HH:MM (par exemple 20:30).' };
  const p = parseParisLocal(`${d}T${t}`);
  return p.ok ? p : { ok: false, message: p.message };
}
