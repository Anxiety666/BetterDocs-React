import type { PrismaClient } from '@robrun/db';
import { fold, synonymsOf } from '../knowledge/normalize';

/**
 * Correction orthographique légère : un mot absent du vocabulaire des fiches publiées est remplacé par le mot connu le plus proche
 * (distance d'édition ≤ 1, ≤ 2 pour les mots longs). Le vocabulaire vient de l'encyclopédie elle-même (aucun service externe).
 * Un mot déjà connu, très court ou contenant un chiffre n'est jamais modifié.
 */
interface Vocab {
  at: number;
  words: Map<string, number>;
  byFirst: Map<string, string[]>;
}
const TTL_MS = 10 * 60_000;
// Sur globalThis (Next peut charger ce module en plusieurs copies) ; remis à zéro après chaque import d'encyclopédie.
const store = globalThis as unknown as { __robrunVocab?: WeakMap<object, Vocab> };
const cacheOf = (): WeakMap<object, Vocab> => (store.__robrunVocab ??= new WeakMap<object, Vocab>());
/** Un vocabulaire encore maigre (encyclopédie en cours d'initialisation) ne reste en cache que quelques secondes. */
const SMALL_VOCAB = 3000;
export function resetVocabularyCache(): void {
  store.__robrunVocab = new WeakMap<object, Vocab>();
}

async function vocabulary(db: PrismaClient, now: number): Promise<Vocab> {
  const hit = cacheOf().get(db);
  if (hit && now - hit.at < (hit.words.size < SMALL_VOCAB ? 5_000 : TTL_MS)) return hit;
  const rows = await db.$queryRawUnsafe<{ word: string; n: number }[]>(
    `SELECT word, nentry::int AS n FROM ts_stat($$SELECT to_tsvector('simple', c."searchText") FROM "KnowledgeChunk" c JOIN "KnowledgeEntry" e ON e.id = c."entryId" WHERE e.status = 'PUBLISHED'$$) WHERE length(word) >= 4 AND word ~ '^[a-z]+$'`,
  );
  const words = new Map(rows.map((r) => [r.word, r.n]));
  const byFirst = new Map<string, string[]>();
  for (const w of words.keys()) {
    const k = w[0]!;
    const l = byFirst.get(k);
    if (l) l.push(w);
    else byFirst.set(k, [w]);
  }
  const v = { at: now, words, byFirst };
  cacheOf().set(db, v);
  return v;
}

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Retourne la question corrigée (mots remplacés, accents et ponctuation conservés pour le reste) et les corrections faites. */
export async function correctTypos(
  db: PrismaClient,
  question: string,
  known: ReadonlySet<string>,
  now: number = Date.now(),
): Promise<{ text: string; fixes: [string, string][] }> {
  let vocab: Vocab;
  try {
    vocab = await vocabulary(db, now);
  } catch {
    return { text: question, fixes: [] };
  }
  const fixes: [string, string][] = [];
  const text = question.replace(/[\p{L}]+/gu, (token) => {
    const f = fold(token);
    if (f.length < 4 || f.includes(' ') || known.has(f) || vocab.words.has(f)) return token;
    // Simple variante de nombre ou de genre d'un mot connu (« expert » / « experts ») : ce n'est pas une faute.
    if ([`${f}s`, `${f}e`, `${f}es`, f.replace(/(s|x)$/u, ''), f.replace(/es$/u, '')].some((w) => w !== f && vocab.words.has(w)))
      return token;
    // Élision collée (« largent » = « l'argent ») : on retire l'article plutôt que de deviner un autre mot.
    if (/^[ld]/u.test(f) && vocab.words.has(f.slice(1))) {
      fixes.push([token, f.slice(1)]);
      return f.slice(1);
    }
    const max = f.length >= 10 ? 2 : 1;
    let best: string | null = null;
    let bestD = max + 1;
    let bestN = -1;
    for (const w of vocab.byFirst.get(f[0]!) ?? []) {
      const d = distance(f, w, max);
      if (d > max) continue;
      const n = vocab.words.get(w) ?? 0;
      if (d < bestD || (d === bestD && n > bestN)) {
        best = w;
        bestD = d;
        bestN = n;
      }
    }
    if (best === null) return token;
    fixes.push([token, best]);
    return best;
  });
  return { text, fixes };
}

/** Mots de la question (≥ 5 lettres) absents de tout le vocabulaire de l'encyclopédie et des règles : sujet inconnu, jamais deviné. */
export async function unknownWords(
  db: PrismaClient,
  text: string,
  known: ReadonlySet<string>,
  now: number = Date.now(),
): Promise<string[]> {
  let vocab: Vocab;
  try {
    vocab = await vocabulary(db, now);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const token of text.match(/[\p{L}]+/gu) ?? []) {
    const f = fold(token);
    const forms = [f, f.replace(/(s|x)$/u, ''), f.replace(/(es)$/u, ''), `${f}s`, `${f}e`, `${f}es`];
    if (
      f.length >= 5 &&
      !f.includes(' ') &&
      !f.endsWith('ment') &&
      !known.has(f) &&
      !forms.some((w) => vocab.words.has(w) || known.has(w)) &&
      !synonymsOf(f).some((w) => vocab.words.has(w) || known.has(w)) &&
      !(
        f.length >= 7 &&
        [...vocab.words.keys(), ...known].some((w) => w.length >= 6 && w.startsWith(f.slice(0, 6)) && Math.abs(w.length - f.length) <= 4)
      )
    )
      out.push(f);
  }
  return out;
}

/**
 * Noms propres (majuscule hors début de phrase, ≥ 4 lettres) absents de TOUT le vocabulaire de l'encyclopédie : un lieu ou un objet
 * que le jeu ne documente pas (« Looty Vegas »). Jamais deviné ni remplacé par un voisin : l'appelant refuse de répondre.
 */
export async function unknownProperNames(
  db: PrismaClient,
  original: string,
  known: ReadonlySet<string>,
  now: number = Date.now(),
): Promise<string[]> {
  let vocab: Vocab;
  try {
    vocab = await vocabulary(db, now);
  } catch {
    return [];
  }
  const out: string[] = [];
  const re = /(^|[.!?]\s+|[\p{L}\d'’,;:)]\s+)(\p{Lu}[\p{L}]{3,})/gu;
  for (const m of original.matchAll(re)) {
    if (m.index === 0 && m[1] === '') continue; // majuscule de début de phrase
    if (/[.!?]\s+$/u.test(m[1] ?? '')) continue;
    const f = fold(m[2] ?? '');
    const forms = [f, f.replace(/(s|x)$/u, ''), `${f}s`];
    if (
      f.length >= 4 &&
      !known.has(f) &&
      !forms.some((w) => vocab.words.has(w) || known.has(w)) &&
      !synonymsOf(f).some((w) => vocab.words.has(w))
    )
      out.push(f);
  }
  return out;
}
