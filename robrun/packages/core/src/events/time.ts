/**
 * Heure des opérations. Les instants sont stockés et comparés en UTC ; seule la SAISIE et l'AFFICHAGE passent par le fuseau du clan
 * (Europe/Paris, heure d'été/hiver gérée par `Intl`, sans table maison). Une heure locale n'a pas toujours un seul instant :
 *  - passage à l'heure d'été : de 02:00 à 02:59 n'existe pas (« nonexistent ») ;
 *  - passage à l'heure d'hiver : de 02:00 à 02:59 existe deux fois (« ambiguous »).
 * Dans ces deux cas la saisie est REFUSÉE avec un message clair (jamais de choix silencieux).
 */
import { CLAN_TIMEZONE } from '../contributions/period';

interface Parts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
}

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLAN_TIMEZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function parisParts(date: Date): Parts {
  const get = (t: string) => Number(fmt.formatToParts(date).find((p) => p.type === t)?.value);
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour'), mi: get('minute') };
}

export type ParisParse = { ok: true; date: Date } | { ok: false; code: 'format' | 'nonexistent' | 'ambiguous'; message: string };

/** `YYYY-MM-DDTHH:mm` (heure du clan) -> instant UTC. */
export function parseParisLocal(local: string): ParisParse {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return { ok: false, code: 'format', message: 'Date ou heure invalide.' };
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(wall);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59)
    return { ok: false, code: 'format', message: 'Date ou heure invalide.' };
  const valid = [60, 120] // décalages possibles de Paris par rapport à UTC (minutes)
    .map((offset) => new Date(wall - offset * 60_000))
    .filter((c) => {
      const p = parisParts(c);
      return p.y === y && p.mo === mo && p.d === d && p.h === h && p.mi === mi;
    });
  if (valid.length === 0)
    return {
      ok: false,
      code: 'nonexistent',
      message: 'Cette heure n’existe pas ce jour-là (passage à l’heure d’été). Choisissez une autre heure.',
    };
  if (valid.length > 1)
    return {
      ok: false,
      code: 'ambiguous',
      message: 'Cette heure existe deux fois ce jour-là (passage à l’heure d’hiver). Choisissez une autre heure.',
    };
  return { ok: true, date: valid[0]! };
}

/** Instant UTC -> `YYYY-MM-DDTHH:mm` à l'heure du clan (pour pré-remplir un formulaire). */
export function toParisLocal(date: Date): string {
  const p = parisParts(date);
  const z = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${z(p.y, 4)}-${z(p.mo)}-${z(p.d)}T${z(p.h)}:${z(p.mi)}`;
}

/** Jour civil à l'heure du clan (`YYYY-MM-DD`), pour regrouper un calendrier. */
export function parisDayKey(date: Date): string {
  return toParisLocal(date).slice(0, 10);
}

const long = new Intl.DateTimeFormat('fr-FR', {
  timeZone: CLAN_TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** « samedi 12 décembre 2026 à 20:30 » (heure de Paris). */
export function formatParis(date: Date): string {
  return long.format(date).replace(' à ', ' à ');
}

/** Durée restante lisible (« dans 2 j 3 h », « dans 45 min »). `null` si l'instant est passé. */
export function formatCountdown(ms: number): string | null {
  if (ms <= 0) return null;
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'dans moins d’une minute';
  if (min < 60) return `dans ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `dans ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
  const d = Math.floor(h / 24);
  return `dans ${d} j${h % 24 ? ` ${h % 24} h` : ''}`;
}
