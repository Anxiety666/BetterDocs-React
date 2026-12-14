import { type Prisma, type Db, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { flagEntriesAffectedByUpdates, buildMetaForgeInputs, writeEntry, type EntryInput } from '../knowledge';
import type { FetchLike, IntelDeps } from '../intel';
import { diffEntry, type FieldChange } from './diff';

/**
 * ZOBIUM LIVE — veille contrôlée des connaissances.
 * - Rafraîchit UNIQUEMENT les données MetaForge autorisées (cache partagé et quotas du fournisseur : une seule lecture par jeu de données).
 * - Une mise à jour d'une fiche PUBLIÉE n'est JAMAIS appliquée à la détection : la fiche proposée est conservée dans `KnowledgeChange.proposed` et
 *   n'est écrite qu'à la validation humaine (les champs corrigés à la main restent protégés par `writeEntry`). Une fiche non publiée est mise à jour.
 * - Une fiche NOUVELLE arrive en BROUILLON : aucune publication automatique, validation humaine obligatoire.
 * - Une fiche disparue de la source n'est jamais supprimée : elle est signalée pour revérification.
 * - Un intervalle minimal entre deux veilles protège le fournisseur et les ressources du serveur.
 */
export const LIVE_SOURCE = 'metaforge-live';
export const LIVE_MIN_INTERVAL_MS = 15 * 60_000;
const MAX_CHANGES_PER_RUN = 400;

export type RefreshResult =
  | {
      ok: true;
      runId: string;
      created: number;
      updated: number;
      unchanged: number;
      protectedCount: number;
      missing: number;
      flagged: number;
      newsChecked: number;
    }
  | { ok: false; code: 'cooldown' | 'unavailable' | 'busy'; retryAfterSeconds?: number };

const asJson = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;

export async function refreshKnowledge(
  deps: IntelDeps,
  actor: { discordId: string; username: string } | null,
  f?: FetchLike,
): Promise<RefreshResult> {
  const prisma: PrismaClient = deps.prisma;
  const now = deps.now();
  return prisma
    .$transaction(async (tx) => {
      // Verrou : une seule veille à la fois, et intervalle minimal.
      const got = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtextextended('knowledge-live', 0)) AS ok`;
      if (!got[0]?.ok) return 'busy' as const;
      const last = await tx.knowledgeImportRun.findFirst({
        where: { source: LIVE_SOURCE },
        orderBy: { startedAt: 'desc' },
        select: { startedAt: true },
      });
      if (last && now.getTime() - last.startedAt.getTime() < LIVE_MIN_INTERVAL_MS)
        return { cooldown: Math.ceil((LIVE_MIN_INTERVAL_MS - (now.getTime() - last.startedAt.getTime())) / 1000) } as const;
      const run = await tx.knowledgeImportRun.create({ data: { source: LIVE_SOURCE, startedAt: now, status: 'RUNNING' } });
      return { runId: run.id } as const;
    })
    .then(async (gate): Promise<RefreshResult> => {
      if (gate === 'busy') return { ok: false, code: 'busy' };
      if ('cooldown' in gate) return { ok: false, code: 'cooldown', retryAfterSeconds: gate.cooldown };
      const runId = gate.runId;
      const res = { created: 0, updated: 0, unchanged: 0, protectedCount: 0, missing: 0, flagged: 0, newsChecked: 0 };
      try {
        const { inputs } = await buildMetaForgeInputs(deps, f);
        const slugs = new Set(inputs.map((i) => i.slug));
        const existing = await prisma.knowledgeEntry.findMany({
          where: { slug: { in: [...slugs] } },
          select: { slug: true, kind: true, nameEn: true, nameFr: true, summary: true, data: true, status: true },
        });
        const bySlug = new Map(existing.map((e) => [e.slug, e]));
        let logged = 0;
        const log = async (c: {
          slug: string;
          entryKind: string;
          change: 'NEW' | 'UPDATED' | 'MISSING';
          fields: string[];
          changes: FieldChange[];
          note?: string;
          proposed?: EntryInput;
        }) => {
          if (logged >= MAX_CHANGES_PER_RUN) return;
          logged++;
          await prisma.knowledgeChange.create({
            data: {
              runId,
              slug: c.slug,
              entryKind: c.entryKind,
              change: c.change,
              fields: c.fields,
              before: asJson(Object.fromEntries(c.changes.map((x) => [x.path, x.before]))),
              after: asJson(Object.fromEntries(c.changes.map((x) => [x.path, x.after]))),
              detectedAt: now,
              note: c.note ?? null,
              ...(c.proposed ? { proposed: asJson(c.proposed) } : {}),
            },
          });
        };
        for (const input of inputs) {
          const cur = bySlug.get(input.slug);
          if (!cur) {
            await writeEntry(prisma, { ...input, status: 'DRAFT' }, 'IMPORT', undefined, now);
            res.created++;
            await log({
              slug: input.slug,
              entryKind: input.kind,
              change: 'NEW',
              fields: ['*'],
              changes: [{ path: 'nameEn', before: null, after: input.nameEn }],
            });
            continue;
          }
          const d = diffEntry(
            { nameEn: cur.nameEn, nameFr: cur.nameFr, summary: cur.summary, data: cur.data },
            { nameEn: input.nameEn, nameFr: input.nameFr ?? null, summary: input.summary ?? '', data: input.data },
          );
          if (cur.status === 'PUBLISHED') {
            // Fiche publiée : rien n'est écrit ici ; une seule proposition en attente par fiche (la plus récente remplace la précédente).
            if (d.fields.length === 0) {
              res.unchanged++;
              continue;
            }
            res.updated++;
            const open = await prisma.knowledgeChange.findFirst({ where: { slug: input.slug, change: 'UPDATED', state: 'PENDING' } });
            if (open) {
              await prisma.knowledgeChange.update({
                where: { id: open.id },
                data: {
                  runId,
                  fields: d.fields,
                  before: asJson(Object.fromEntries(d.changes.map((x) => [x.path, x.before]))),
                  after: asJson(Object.fromEntries(d.changes.map((x) => [x.path, x.after]))),
                  proposed: asJson(input),
                  detectedAt: now,
                },
              });
            } else
              await log({
                slug: input.slug,
                entryKind: cur.kind,
                change: 'UPDATED',
                fields: d.fields,
                changes: d.changes,
                proposed: input,
                note: 'Mise à jour proposée par la source : non appliquée tant qu’elle n’est pas validée.',
              });
            continue;
          }
          const w = await writeEntry(prisma, { ...input, status: undefined }, 'IMPORT', undefined, now);
          if (w.outcome === 'updated') res.updated++;
          else if (w.outcome === 'protected') res.protectedCount++;
          else res.unchanged++;
        }
        // Fiches importées qui ne sont plus dans la source : à revérifier (jamais supprimées).
        const gone = await prisma.knowledgeEntry.findMany({
          where: {
            origin: 'IMPORT',
            status: 'PUBLISHED',
            slug: { notIn: [...slugs] },
            kind: { in: ['ITEM', 'WEAPON', 'KEY', 'ARMOR', 'VEHICLE', 'HEIST'] },
          },
          select: { slug: true, kind: true },
        });
        for (const g of gone) {
          const open = await prisma.knowledgeChange.count({ where: { slug: g.slug, change: 'MISSING', state: 'PENDING' } });
          if (open > 0) continue;
          res.missing++;
          await log({
            slug: g.slug,
            entryKind: g.kind,
            change: 'MISSING',
            fields: ['*'],
            changes: [{ path: 'source', before: 'présente', after: 'absente' }],
          });
        }
        const scan = await flagEntriesAffectedByUpdates(deps, f).catch(() => ({ checkedNews: 0, flagged: 0 }));
        res.flagged = scan.flagged;
        res.newsChecked = scan.checkedNews;
        await prisma.knowledgeImportRun.update({
          where: { id: runId },
          data: {
            finishedAt: deps.now(),
            status: 'OK',
            created: res.created,
            updated: res.updated,
            unchanged: res.unchanged,
            protectedCount: res.protectedCount,
          },
        });
        await writeAudit(prisma, {
          category: 'SYSTEM',
          action: 'knowledge.live_refresh',
          actorDiscordId: actor?.discordId ?? null,
          actorName: actor?.username ?? 'système',
          targetType: 'knowledge_run',
          targetId: runId,
          details: { created: res.created, updated: res.updated, protected: res.protectedCount, missing: res.missing },
        });
        return { ok: true, runId, ...res };
      } catch (e) {
        await prisma.knowledgeImportRun.update({
          where: { id: runId },
          data: {
            finishedAt: deps.now(),
            status: 'FAILED',
            errorCode: e instanceof Error && /^[a-z_]{3,30}$/u.test(e.message) ? e.message : 'refresh_error',
          },
        });
        return { ok: false, code: 'unavailable' };
      }
    });
}

// ───────────────────────────── relecture humaine
export type ReviewResult = 'ok' | 'not_found' | 'already' | 'missing_entry';

/**
 * Décision du staff (`wiki.manage`) sur un changement : NEW validé = fiche publiée ; NEW refusé = archivée ; MISSING validé = fiche marquée « absente de la source » ;
 * UPDATED validé = la fiche proposée par la source est ENFIN écrite (champs corrigés à la main toujours protégés) ; UPDATED refusé = fiche inchangée.
 * La décision est réclamée de façon atomique (une seule décision par changement, même à deux relecteurs simultanés).
 */
export async function reviewChange(
  prisma: PrismaClient,
  actor: { userId: string; discordId: string; username: string },
  id: string,
  decision: 'VALIDATED' | 'REJECTED',
  note: string | null,
  now: Date = new Date(),
): Promise<ReviewResult> {
  const ch = await prisma.knowledgeChange.findUnique({ where: { id } });
  if (!ch) return 'not_found';
  if (ch.state !== 'PENDING') return 'already';
  const entry = await prisma.knowledgeEntry.findUnique({ where: { slug: ch.slug } });
  if (!entry && ch.change !== 'MISSING') return 'missing_entry';
  const claimed = await prisma.$transaction(async (tx) => {
    const r = await tx.knowledgeChange.updateMany({
      where: { id, state: 'PENDING' },
      data: { state: decision, reviewedById: actor.userId, reviewedAt: now, note: note?.trim().slice(0, 300) ?? ch.note },
    });
    if (r.count !== 1) return false;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'knowledge.change_reviewed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'knowledge_change',
      targetId: id,
      details: { decision, change: ch.change, slug: ch.slug },
    });
    return true;
  });
  if (!claimed) return 'already';
  try {
    if (entry) {
      const base = { slug: entry.slug, kind: entry.kind as EntryInput['kind'], category: entry.category, nameEn: entry.nameEn };
      const who = { discordId: actor.discordId, name: actor.username };
      if (ch.change === 'NEW')
        await writeEntry(prisma, { ...base, status: decision === 'VALIDATED' ? 'PUBLISHED' : 'ARCHIVED' }, 'MANUAL', who, now);
      else if (ch.change === 'UPDATED' && decision === 'VALIDATED' && ch.proposed)
        await writeEntry(prisma, { ...(ch.proposed as unknown as EntryInput), status: undefined }, 'IMPORT', who, now);
      else if (ch.change === 'MISSING' && decision === 'VALIDATED')
        await writeEntry(
          prisma,
          {
            ...base,
            outdatedNote: `Absente de la source de données lors de la veille du ${now.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })} (confirmé par le staff) : à revérifier.`,
          },
          'MANUAL',
          who,
          now,
        );
    }
  } catch (e) {
    // L'application a échoué : la décision est annulée pour pouvoir être rejouée.
    await prisma.knowledgeChange.updateMany({
      where: { id, state: decision },
      data: { state: 'PENDING', reviewedById: null, reviewedAt: null },
    });
    throw e;
  }
  return 'ok';
}

// ───────────────────────────── tableau de bord
export interface LiveDashboard {
  pending: { NEW: number; UPDATED: number; MISSING: number };
  runs: {
    id: string;
    startedAt: Date;
    status: string;
    created: number;
    updated: number;
    protectedCount: number;
    errorCode: string | null;
  }[];
  nextAllowedAt: Date | null;
  changes: {
    id: string;
    slug: string;
    entryKind: string;
    change: string;
    fields: string[];
    before: unknown;
    after: unknown;
    note: string | null;
    detectedAt: Date;
  }[];
  reverify: { slug: string; title: string; kind: string; reliability: string; reasons: string[] }[];
}

const STALE_DAYS = 60;

/** Fiches à revérifier : notes « à revérifier », fiabilité à confirmer ou obsolète, jamais vérifiées ou vérifiées il y a longtemps, sans source. */
export async function entriesToReverify(db: Db, now: Date, take = 60): Promise<LiveDashboard['reverify']> {
  const stale = new Date(now.getTime() - STALE_DAYS * 86_400_000);
  const rows = await db.knowledgeEntry.findMany({
    where: {
      status: 'PUBLISHED',
      OR: [
        { outdatedNote: { not: null } },
        { reliability: { in: ['OUTDATED', 'TO_CONFIRM'] } },
        { verifiedAt: null },
        { verifiedAt: { lt: stale } },
        { sources: { none: {} } },
        { summary: '' },
      ],
    },
    select: {
      slug: true,
      nameEn: true,
      nameFr: true,
      kind: true,
      reliability: true,
      outdatedNote: true,
      verifiedAt: true,
      summary: true,
      _count: { select: { sources: true } },
    },
    orderBy: { updatedAt: 'desc' },
    take: 400,
  });
  const scored = rows.map((r) => {
    const reasons: string[] = [];
    if (r.outdatedNote) reasons.push('note « à revérifier »');
    if (r.reliability === 'OUTDATED') reasons.push('marquée obsolète');
    if (r.reliability === 'TO_CONFIRM') reasons.push('information à confirmer');
    if (!r.verifiedAt) reasons.push('jamais vérifiée');
    else if (r.verifiedAt < stale) reasons.push(`vérifiée il y a plus de ${STALE_DAYS} jours`);
    if (r._count.sources === 0) reasons.push('aucune source');
    if (!r.summary) reasons.push('résumé vide');
    return { slug: r.slug, title: r.nameFr ?? r.nameEn, kind: r.kind, reliability: r.reliability, reasons };
  });
  const weight = (x: { reasons: string[] }) =>
    x.reasons.filter((s) => s.startsWith('note') || s.startsWith('marquée') || s === 'aucune source').length * 3 + x.reasons.length;
  return scored
    .filter((x) => x.reasons.length > 0)
    .sort((a, b) => weight(b) - weight(a) || a.slug.localeCompare(b.slug))
    .slice(0, take);
}

export async function liveDashboard(db: Db, now: Date): Promise<LiveDashboard> {
  const [grouped, runs, changes, last, reverify] = await Promise.all([
    db.knowledgeChange.groupBy({ by: ['change'], where: { state: 'PENDING' }, _count: { _all: true } }),
    db.knowledgeImportRun.findMany({ where: { source: LIVE_SOURCE }, orderBy: { startedAt: 'desc' }, take: 8 }),
    db.knowledgeChange.findMany({ where: { state: 'PENDING' }, orderBy: [{ detectedAt: 'desc' }, { slug: 'asc' }], take: 100 }),
    db.knowledgeImportRun.findFirst({ where: { source: LIVE_SOURCE }, orderBy: { startedAt: 'desc' }, select: { startedAt: true } }),
    entriesToReverify(db, now),
  ]);
  const pending = { NEW: 0, UPDATED: 0, MISSING: 0 };
  for (const g of grouped) if (g.change in pending) pending[g.change as keyof typeof pending] = g._count._all;
  return {
    pending,
    runs: runs.map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      status: r.status,
      created: r.created,
      updated: r.updated,
      protectedCount: r.protectedCount,
      errorCode: r.errorCode,
    })),
    nextAllowedAt: last ? new Date(last.startedAt.getTime() + LIVE_MIN_INTERVAL_MS) : null,
    changes: changes.map((c) => ({
      id: c.id,
      slug: c.slug,
      entryKind: c.entryKind,
      change: c.change,
      fields: c.fields,
      before: c.before,
      after: c.after,
      note: c.note,
      detectedAt: c.detectedAt,
    })),
    reverify,
  };
}

export { diffEntry, diffData, describeChange } from './diff';

/** Fiche de l'encyclopédie mise à jour ou ajoutée après VALIDATION humaine d'un changement détecté (lecture seule, fiches PUBLIÉES). */
export interface PublishedUpdate {
  slug: string;
  title: string;
  kind: string;
  change: 'NEW' | 'UPDATED';
  fields: string[];
  at: Date;
}

/** Historique des publications visibles par les membres : seulement des changements VALIDÉS et des fiches PUBLIÉES. */
export async function recentPublishedUpdates(db: Db, take = 20): Promise<PublishedUpdate[]> {
  const changes = await db.knowledgeChange.findMany({
    where: { state: 'VALIDATED', change: { in: ['NEW', 'UPDATED'] } },
    orderBy: [{ reviewedAt: 'desc' }, { detectedAt: 'desc' }],
    take: take * 3,
    select: { slug: true, change: true, fields: true, reviewedAt: true, detectedAt: true },
  });
  if (changes.length === 0) return [];
  const entries = await db.knowledgeEntry.findMany({
    where: { slug: { in: [...new Set(changes.map((c) => c.slug))] }, status: 'PUBLISHED' },
    select: { slug: true, nameFr: true, nameEn: true, kind: true },
  });
  const bySlug = new Map(entries.map((e) => [e.slug, e]));
  const out: PublishedUpdate[] = [];
  const seen = new Set<string>();
  for (const c of changes) {
    const e = bySlug.get(c.slug);
    if (!e || seen.has(c.slug)) continue;
    seen.add(c.slug);
    out.push({
      slug: c.slug,
      title: e.nameFr ?? e.nameEn,
      kind: e.kind,
      change: c.change as 'NEW' | 'UPDATED',
      fields: c.fields,
      at: c.reviewedAt ?? c.detectedAt,
    });
    if (out.length >= take) break;
  }
  return out;
}
