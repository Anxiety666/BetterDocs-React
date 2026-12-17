/**
 * Importation par lots des images (phase 13.2.4) : appariement STRICTEMENT par identifiant (slug ou identifiant d'icône source), jamais par ressemblance
 * de nom. Fonctions pures (planification) + application en base (propositions, validation et rejet groupés). Aucune image n'est téléchargée ici :
 * les fichiers viennent d'un dossier local fourni par l'administrateur, déjà autorisé par écrit.
 */
import type { Db } from '@robrun/db';
import { isSafeAssetPath, type ImageStatus } from './policy';
import { AssetError, proposeImage, rejectImage, validateImage, type Actor } from './service';

export interface CatalogRef {
  slug: string;
  externalId: string | null;
  imageStatus: ImageStatus | string;
  imageSha256: string | null;
}

export interface ImportFileInput {
  /** Nom du fichier sans dossier. */
  file: string;
  sha256: string;
}

export type ImportAction = 'propose' | 'replace' | 'skip';
export type ImportReason =
  'ok' | 'unknown_id' | 'ambiguous_id' | 'duplicate_content' | 'duplicate_target' | 'already_validated' | 'same_image';

export interface ImportPlanEntry {
  file: string;
  slug: string | null;
  candidates: string[];
  action: ImportAction;
  reason: ImportReason;
  sha256: string;
}

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const normId = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Nom de fichier sans extension (`cb45_m2.png` → `cb45_m2`). */
export function baseName(file: string): string {
  return file.replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]+$/, '');
}

/**
 * Apparie un fichier à un objet : 1) slug exact, 2) identifiant d'icône source exact. Un identifiant source partagé par plusieurs objets est
 * « ambigu » et n'est jamais attribué automatiquement. Le nom d'affichage n'est JAMAIS utilisé.
 */
export function matchByIdentifier(
  file: string,
  catalog: CatalogRef[],
): { slug: string | null; candidates: string[]; reason: 'ok' | 'unknown_id' | 'ambiguous_id' } {
  const base = baseName(file);
  const slugKey = norm(base);
  const bySlug = catalog.filter((c) => c.slug === slugKey);
  if (bySlug.length === 1) return { slug: bySlug[0]!.slug, candidates: [bySlug[0]!.slug], reason: 'ok' };
  const idKey = normId(base);
  const byId = catalog.filter((c) => c.externalId && normId(c.externalId) === idKey);
  if (byId.length === 1) return { slug: byId[0]!.slug, candidates: [byId[0]!.slug], reason: 'ok' };
  if (byId.length > 1) return { slug: null, candidates: byId.map((c) => c.slug).sort(), reason: 'ambiguous_id' };
  return { slug: null, candidates: [], reason: 'unknown_id' };
}

/** Plan d'importation d'un lot : jamais d'écriture. Un objet déjà validé n'est remplacé que si `replaceValidated` est demandé. */
export function planImport(files: ImportFileInput[], catalog: CatalogRef[], opts: { replaceValidated?: boolean } = {}): ImportPlanEntry[] {
  const bySlug = new Map(catalog.map((c) => [c.slug, c]));
  const seenHash = new Map<string, string>();
  const seenTarget = new Map<string, string>();
  const out: ImportPlanEntry[] = [];
  for (const f of [...files].sort((a, b) => a.file.localeCompare(b.file))) {
    const m = matchByIdentifier(f.file, catalog);
    const base = { file: f.file, slug: m.slug, candidates: m.candidates, sha256: f.sha256 };
    if (!m.slug) {
      out.push({ ...base, action: 'skip', reason: m.reason });
      continue;
    }
    const dupOf = seenHash.get(f.sha256);
    if (dupOf) {
      out.push({ ...base, action: 'skip', reason: 'duplicate_content' });
      continue;
    }
    if (seenTarget.has(m.slug)) {
      out.push({ ...base, action: 'skip', reason: 'duplicate_target' });
      continue;
    }
    const cur = bySlug.get(m.slug)!;
    if (cur.imageSha256 === f.sha256) {
      out.push({ ...base, action: 'skip', reason: 'same_image' });
      continue;
    }
    if (cur.imageStatus === 'VALIDATED' && !opts.replaceValidated) {
      out.push({ ...base, action: 'skip', reason: 'already_validated' });
      continue;
    }
    seenHash.set(f.sha256, f.file);
    seenTarget.set(m.slug, f.file);
    out.push({ ...base, action: cur.imageStatus === 'VALIDATED' ? 'replace' : 'propose', reason: 'ok' });
  }
  return out;
}

export const IMPORT_REASON_LABEL: Record<ImportReason, string> = {
  ok: 'Prêt à proposer',
  unknown_id: 'Identifiant inconnu du catalogue',
  ambiguous_id: 'Identifiant partagé par plusieurs objets : à associer à la main',
  duplicate_content: 'Même contenu qu’un autre fichier du lot',
  duplicate_target: 'Un autre fichier vise déjà cet objet',
  already_validated: 'Objet déjà validé (remplacement non demandé)',
  same_image: 'Image identique déjà enregistrée',
};

export const BATCH_MAX = 200;

export interface BatchResult {
  done: string[];
  failed: { slug: string; code: string }[];
}

function checkBatch(slugs: string[]): string[] {
  const u = [...new Set(slugs)];
  if (u.length === 0 || u.length > BATCH_MAX) throw new AssetError('bad_request', `Un lot contient de 1 à ${BATCH_MAX} objets.`);
  return u;
}

/** Enregistre les propositions d'un plan (chemin local déjà posé par l'outil d'optimisation). Chaque objet est traité à part ; un échec n'arrête pas le lot. */
export async function applyImportPlan(
  db: Db,
  entries: { slug: string; imagePath: string; sha256: string }[],
  actor: Actor,
): Promise<BatchResult> {
  const r: BatchResult = { done: [], failed: [] };
  for (const e of entries.slice(0, 2000)) {
    try {
      if (!isSafeAssetPath(e.imagePath)) throw new AssetError('bad_request', 'Chemin invalide.');
      await proposeImage(db, e.slug, { imagePath: e.imagePath, imageSha256: e.sha256, actor });
      r.done.push(e.slug);
    } catch (err) {
      r.failed.push({ slug: e.slug, code: err instanceof AssetError ? err.code : 'erreur' });
    }
  }
  return r;
}

/** Validation groupée : une même licence décrite pour tout le lot ; seuls les objets au statut PROPOSED sont validés. */
export async function validateBatch(db: Db, slugs: string[], input: { license: string; actor: Actor; now?: Date }): Promise<BatchResult> {
  const list = checkBatch(slugs);
  const r: BatchResult = { done: [], failed: [] };
  const rows = await db.gameAsset.findMany({ where: { slug: { in: list } }, select: { slug: true, imageStatus: true } });
  const status = new Map(rows.map((x) => [x.slug, x.imageStatus]));
  for (const slug of list) {
    if (status.get(slug) !== 'PROPOSED') {
      r.failed.push({ slug, code: status.has(slug) ? 'pas_en_attente' : 'not_found' });
      continue;
    }
    try {
      await validateImage(db, slug, input);
      r.done.push(slug);
    } catch (err) {
      r.failed.push({ slug, code: err instanceof AssetError ? err.code : 'erreur' });
    }
  }
  return r;
}

export async function rejectBatch(db: Db, slugs: string[], input: { reason: string; actor: Actor }): Promise<BatchResult> {
  const list = checkBatch(slugs);
  const r: BatchResult = { done: [], failed: [] };
  for (const slug of list) {
    try {
      await rejectImage(db, slug, input);
      r.done.push(slug);
    } catch (err) {
      r.failed.push({ slug, code: err instanceof AssetError ? err.code : 'erreur' });
    }
  }
  return r;
}
