/** Comparaison pure de deux versions d'une fiche (ZOBIUM LIVE). Aucune écriture : on décrit seulement ce qui a changé. */

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const MAX_PATHS = 40;
const MAX_VALUE = 200;

/** Aplatit un JSON en chemins → valeur (« gear.0.buy » → 5000 ). Les valeurs longues sont tronquées. */
export function flatten(v: unknown, prefix = '', out: Record<string, Json> = {}): Record<string, Json> {
  if (v === null || v === undefined) {
    if (prefix) out[prefix] = null;
    return out;
  }
  if (Array.isArray(v)) {
    if (v.length === 0 && prefix) out[prefix] = '[]';
    v.forEach((x, i) => flatten(x, prefix ? `${prefix}.${i}` : String(i), out));
    return out;
  }
  if (typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0 && prefix) out[prefix] = '{}';
    for (const [k, x] of entries) flatten(x, prefix ? `${prefix}.${k}` : k, out);
    return out;
  }
  if (typeof v === 'number' || typeof v === 'boolean') out[prefix] = v;
  else out[prefix] = (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, MAX_VALUE);
  return out;
}

export interface FieldChange {
  path: string;
  before: Json;
  after: Json;
}

/** Différences champ par champ entre deux objets de données (ajout, retrait, modification). Au plus 40 chemins, triés. */
export function diffData(before: unknown, after: unknown): FieldChange[] {
  const a = flatten(before);
  const b = flatten(after);
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const out: FieldChange[] = [];
  for (const k of keys) {
    const x = k in a ? a[k]! : null;
    const y = k in b ? b[k]! : null;
    if (x !== y) out.push({ path: k, before: x, after: y });
    if (out.length >= MAX_PATHS) break;
  }
  return out;
}

export interface EntrySnapshot {
  nameEn: string;
  nameFr?: string | null;
  summary?: string | null;
  data?: unknown;
}

export interface EntryDiff {
  /** Champs de premier niveau modifiés (`data` détaillé ligne à ligne). */
  fields: string[];
  changes: FieldChange[];
}

/** Compare une fiche existante à la version entrante. `fields` vide = rien à signaler. */
export function diffEntry(current: EntrySnapshot, incoming: EntrySnapshot): EntryDiff {
  const fields: string[] = [];
  const changes: FieldChange[] = [];
  for (const f of ['nameEn', 'nameFr', 'summary'] as const) {
    const x = current[f] ?? null;
    const y = incoming[f] ?? null;
    if ((x ?? '') !== (y ?? '')) {
      fields.push(f);
      changes.push({
        path: f,
        before: x === null ? null : String(x).slice(0, MAX_VALUE),
        after: y === null ? null : String(y).slice(0, MAX_VALUE),
      });
    }
  }
  const d = diffData(current.data ?? {}, incoming.data ?? {});
  if (d.length > 0) {
    fields.push('data');
    changes.push(...d.map((c) => ({ ...c, path: `data.${c.path}` })));
  }
  return { fields, changes: changes.slice(0, MAX_PATHS) };
}

/** Vue lisible d'un changement chiffré : « buy : 5 000 → 6 500 (+30 %) ». */
export function describeChange(c: FieldChange): string {
  const fmt = (v: Json) =>
    typeof v === 'number' ? v.toLocaleString('fr-FR') : v === null ? '—' : typeof v === 'string' ? v : JSON.stringify(v);
  if (typeof c.before === 'number' && typeof c.after === 'number' && c.before !== 0) {
    const pct = Math.round(((c.after - c.before) / Math.abs(c.before)) * 100);
    return `${c.path} : ${fmt(c.before)} → ${fmt(c.after)} (${pct >= 0 ? '+' : ''}${pct} %)`;
  }
  return `${c.path} : ${fmt(c.before)} → ${fmt(c.after)}`;
}
