import { createHash } from 'node:crypto';
import { z } from 'zod';
import { FORBIDDEN_FOR_SITE, ALL_BITS, bitOf, hasBit, parseBits } from './bits';
import type { DiscordManagedChannel, DiscordRoleData } from '../discord/types';
import { isSnowflake } from '../discord/snowflake';

/**
 * Instantané de STRUCTURE du serveur (rôles, catégories, salons, droits de salon) : sauvegarde, comparaison, simulation et
 * restauration sélective. Aucun message, aucun membre, aucun jeton, aucune donnée personnelle : seulement la configuration.
 */
export const SNAPSHOT_VERSION = 1 as const;
export const SNAPSHOT_LIMITS = { roles: 250, channels: 500, overwrites: 100 } as const;

const snowflake = z.string().refine(isSnowflake, 'identifiant invalide');
const bits = z.string().regex(/^\d{1,20}$/);

export const snapshotSchema = z
  .object({
    version: z.literal(SNAPSHOT_VERSION),
    guildId: snowflake,
    capturedAt: z.string().max(40),
    roles: z
      .array(
        z.object({
          id: snowflake,
          name: z.string().min(1).max(100),
          color: z.number().int().min(0).max(0xffffff),
          position: z.number().int().min(0).max(1000),
          permissions: bits,
          hoist: z.boolean(),
          mentionable: z.boolean(),
          managed: z.boolean(),
        }),
      )
      .max(SNAPSHOT_LIMITS.roles),
    channels: z
      .array(
        z.object({
          id: snowflake,
          name: z.string().min(1).max(100),
          type: z.union([z.literal(0), z.literal(2), z.literal(4), z.literal(5), z.literal(13), z.literal(15)]),
          position: z.number().int().min(0).max(5000),
          parentId: snowflake.nullable(),
          topic: z.string().max(1024).nullable(),
          nsfw: z.boolean(),
          slowmode: z.number().int().min(0).max(21600),
          userLimit: z.number().int().min(0).max(99),
          overwrites: z
            .array(z.object({ id: snowflake, type: z.enum(['role', 'member']), allow: bits, deny: bits }))
            .max(SNAPSHOT_LIMITS.overwrites),
        }),
      )
      .max(SNAPSHOT_LIMITS.channels),
  })
  .strict();

export type StructureSnapshot = z.infer<typeof snapshotSchema>;
export type SnapshotRole = StructureSnapshot['roles'][number];
export type SnapshotChannel = StructureSnapshot['channels'][number];

/** Capture : les surcharges propres à un MEMBRE sont écartées (donnée personnelle, inutile à la configuration). */
export function captureSnapshot(p: {
  guildId: string;
  now: Date;
  roles: readonly (DiscordRoleData & { hoist?: boolean })[];
  channels: readonly DiscordManagedChannel[];
}): StructureSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    guildId: p.guildId,
    capturedAt: p.now.toISOString(),
    roles: p.roles
      .map((r) => ({
        id: r.id,
        name: r.name.slice(0, 100) || 'rôle',
        color: r.color & 0xffffff,
        position: r.position,
        permissions: r.permissions ?? '0',
        hoist: r.hoist === true,
        mentionable: r.mentionable === true,
        managed: r.managed,
      }))
      .sort((a, b) => b.position - a.position || a.id.localeCompare(b.id)),
    channels: p.channels
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        position: c.position,
        parentId: c.parentId,
        topic: c.topic,
        nsfw: c.nsfw,
        slowmode: c.slowmode,
        userLimit: c.userLimit,
        overwrites: c.overwrites.filter((o) => o.type === 'role'),
      }))
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
  };
}

/** Empreinte stable (JSON canonique) : détecte une altération d'un export. */
export function snapshotDigest(s: StructureSnapshot): string {
  return createHash('sha256').update(JSON.stringify(s)).digest('hex');
}

export interface ExportEnvelope {
  format: 'el-zobium-server-structure';
  digest: string;
  snapshot: StructureSnapshot;
}

export function exportSnapshot(s: StructureSnapshot): ExportEnvelope {
  return { format: 'el-zobium-server-structure', digest: snapshotDigest(s), snapshot: s };
}

/** Import : forme stricte, limites, empreinte vérifiée ; refus de toute clé inconnue (jamais de jeton ni de secret accepté). */
export function parseImport(raw: unknown): { ok: true; snapshot: StructureSnapshot } | { ok: false; code: string; message: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, code: 'format', message: 'Fichier invalide.' };
  const env = raw as Partial<ExportEnvelope>;
  if (env.format !== 'el-zobium-server-structure' || typeof env.digest !== 'string')
    return { ok: false, code: 'format', message: 'Ce fichier n’est pas un export de structure EL ZOBIUM.' };
  const parsed = snapshotSchema.safeParse(env.snapshot);
  if (!parsed.success)
    return { ok: false, code: 'contenu', message: 'Le contenu de l’export est invalide ou contient des champs inconnus.' };
  if (snapshotDigest(parsed.data) !== env.digest)
    return { ok: false, code: 'empreinte', message: 'L’empreinte ne correspond pas : le fichier a été modifié.' };
  return { ok: true, snapshot: parsed.data };
}

// ---------------------------------------------------------------------------------------------------------------- comparaison

export interface FieldChange {
  field: string;
  from: string | number | boolean | null;
  to: string | number | boolean | null;
}

export interface DiffEntry {
  kind: 'role' | 'channel';
  change: 'added' | 'removed' | 'changed';
  id: string;
  name: string;
  fields: FieldChange[];
}

const ROLE_FIELDS = ['name', 'color', 'permissions', 'hoist', 'mentionable', 'position'] as const;
const CHANNEL_FIELDS = ['name', 'type', 'parentId', 'topic', 'nsfw', 'slowmode', 'userLimit', 'position'] as const;

function overwritesKey(c: SnapshotChannel): string {
  return c.overwrites
    .map((o) => `${o.id}:${o.allow}:${o.deny}`)
    .sort()
    .join('|');
}

/** Différences de A (référence) vers B (état comparé) : « added » = présent dans B seulement. */
export function diffSnapshots(a: StructureSnapshot, b: StructureSnapshot): DiffEntry[] {
  const out: DiffEntry[] = [];
  const ar = new Map(a.roles.map((r) => [r.id, r]));
  const br = new Map(b.roles.map((r) => [r.id, r]));
  for (const r of b.roles) {
    const o = ar.get(r.id);
    if (!o) out.push({ kind: 'role', change: 'added', id: r.id, name: r.name, fields: [] });
    else {
      const fields = ROLE_FIELDS.filter((f) => o[f] !== r[f]).map((f) => ({ field: f, from: o[f], to: r[f] }));
      if (fields.length) out.push({ kind: 'role', change: 'changed', id: r.id, name: r.name, fields });
    }
  }
  for (const r of a.roles) if (!br.has(r.id)) out.push({ kind: 'role', change: 'removed', id: r.id, name: r.name, fields: [] });
  const ac = new Map(a.channels.map((c) => [c.id, c]));
  const bc = new Map(b.channels.map((c) => [c.id, c]));
  for (const c of b.channels) {
    const o = ac.get(c.id);
    if (!o) out.push({ kind: 'channel', change: 'added', id: c.id, name: c.name, fields: [] });
    else {
      const fields: FieldChange[] = CHANNEL_FIELDS.filter((f) => o[f] !== c[f]).map((f) => ({ field: f, from: o[f], to: c[f] }));
      if (overwritesKey(o) !== overwritesKey(c)) fields.push({ field: 'overwrites', from: o.overwrites.length, to: c.overwrites.length });
      if (fields.length) out.push({ kind: 'channel', change: 'changed', id: c.id, name: c.name, fields });
    }
  }
  for (const c of a.channels) if (!bc.has(c.id)) out.push({ kind: 'channel', change: 'removed', id: c.id, name: c.name, fields: [] });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- restauration

export type RestoreOp =
  | { opId: string; kind: 'role'; action: 'update'; id: string; name: string; fields: FieldChange[]; risk: 'normal' | 'eleve' }
  | { opId: string; kind: 'role'; action: 'create'; id: string; name: string; role: SnapshotRole; risk: 'normal' | 'eleve' }
  | { opId: string; kind: 'channel'; action: 'update'; id: string; name: string; fields: FieldChange[]; risk: 'normal' | 'eleve' }
  | { opId: string; kind: 'channel'; action: 'create'; id: string; name: string; channel: SnapshotChannel; risk: 'normal' | 'eleve' };

/**
 * Simulation de restauration de `target` (la sauvegarde) sur `current` (l'état réel). La restauration ne SUPPRIME JAMAIS rien :
 * elle recrée ce qui manque et réaligne ce qui diffère ; les éléments créés depuis la sauvegarde sont signalés, jamais retirés.
 * Le droit Administrateur n'est jamais restauré. Les rôles gérés (intégrations) sont ignorés.
 */
export function planRestore(target: StructureSnapshot, current: StructureSnapshot): { ops: RestoreOp[]; ignored: string[] } {
  const ops: RestoreOp[] = [];
  const ignored: string[] = [];
  const curRoles = new Map(current.roles.map((r) => [r.id, r]));
  const curChannels = new Map(current.channels.map((c) => [c.id, c]));
  const cleanPerms = (p: string) => (parseBits(p) & ~FORBIDDEN_FOR_SITE).toString();
  for (const r of target.roles) {
    if (r.id === target.guildId) {
      const cur = curRoles.get(r.id);
      if (cur && cur.permissions !== cleanPerms(r.permissions))
        ops.push({
          opId: `role:${r.id}`,
          kind: 'role',
          action: 'update',
          id: r.id,
          name: '@everyone',
          fields: [{ field: 'permissions', from: cur.permissions, to: cleanPerms(r.permissions) }],
          risk: 'eleve',
        });
      continue;
    }
    if (r.managed) {
      ignored.push(`Rôle géré ignoré : ${r.name}`);
      continue;
    }
    const cur = curRoles.get(r.id);
    const wantPerms = cleanPerms(r.permissions);
    if (hasBit(parseBits(r.permissions), FORBIDDEN_FOR_SITE)) ignored.push(`Droit Administrateur non restauré pour « ${r.name} »`);
    if (!cur) {
      ops.push({
        opId: `role:${r.id}`,
        kind: 'role',
        action: 'create',
        id: r.id,
        name: r.name,
        role: { ...r, permissions: wantPerms },
        risk: 'eleve',
      });
      continue;
    }
    const fields: FieldChange[] = [];
    for (const f of ['name', 'color', 'hoist', 'mentionable'] as const)
      if (cur[f] !== r[f]) fields.push({ field: f, from: cur[f], to: r[f] });
    if (cur.permissions !== wantPerms) fields.push({ field: 'permissions', from: cur.permissions, to: wantPerms });
    if (fields.length)
      ops.push({
        opId: `role:${r.id}`,
        kind: 'role',
        action: 'update',
        id: r.id,
        name: r.name,
        fields,
        risk: fields.some((f) => f.field === 'permissions') ? 'eleve' : 'normal',
      });
  }
  for (const c of target.channels) {
    const cur = curChannels.get(c.id);
    if (!cur) {
      ops.push({ opId: `channel:${c.id}`, kind: 'channel', action: 'create', id: c.id, name: c.name, channel: c, risk: 'normal' });
      continue;
    }
    const fields: FieldChange[] = [];
    for (const f of ['name', 'parentId', 'topic', 'nsfw', 'slowmode', 'userLimit'] as const)
      if (cur[f] !== c[f]) fields.push({ field: f, from: cur[f], to: c[f] });
    if (overwritesKey(cur) !== overwritesKey(c)) fields.push({ field: 'overwrites', from: cur.overwrites.length, to: c.overwrites.length });
    if (fields.length)
      ops.push({
        opId: `channel:${c.id}`,
        kind: 'channel',
        action: 'update',
        id: c.id,
        name: c.name,
        fields,
        risk: fields.some((f) => f.field === 'overwrites') ? 'eleve' : 'normal',
      });
  }
  const added = current.roles.filter((r) => !target.roles.some((t) => t.id === r.id)).length;
  const addedC = current.channels.filter((c) => !target.channels.some((t) => t.id === c.id)).length;
  if (added) ignored.push(`${added} rôle(s) créé(s) depuis la sauvegarde : conservés (jamais supprimés).`);
  if (addedC) ignored.push(`${addedC} salon(s) créé(s) depuis la sauvegarde : conservés (jamais supprimés).`);
  return { ops, ignored };
}

/** Phrase de confirmation renforcée d'une restauration sélective, selon le nombre d'opérations et leur risque. */
export function restoreConfirmPhrase(ops: readonly RestoreOp[]): string | null {
  if (ops.length === 0) return null;
  return ops.some((o) => o.risk === 'eleve') || ops.length > 10 ? 'CONFIRMER RESTAURATION' : null;
}

// ---------------------------------------------------------------------------------------------------------------- salons

export interface ChannelEditCheck {
  ok: boolean;
  code?: string;
  message?: string;
}

const MANAGE_CHANNELS = bitOf('MANAGE_CHANNELS');
const ADMINISTRATOR = bitOf('ADMINISTRATOR');

/** Droit Discord « Gérer les salons » exigé de l'acteur ET du bot pour toute écriture de structure. */
export function checkChannelRights(actorPerms: bigint, botPerms: bigint): ChannelEditCheck {
  const can = (p: bigint) => hasBit(p, MANAGE_CHANNELS) || hasBit(p, ADMINISTRATOR);
  if (!can(actorPerms))
    return { ok: false, code: 'acteur_sans_droit_discord', message: 'Vous n’avez pas le droit Discord « Gérer les salons ».' };
  if (!can(botPerms)) return { ok: false, code: 'bot_sans_droit', message: 'Le bot n’a pas le droit Discord « Gérer les salons ».' };
  return { ok: true };
}

/**
 * Surcharges de droits d'un salon : on n'accorde (allow) que des droits que l'acteur possède, jamais Administrateur ni
 * « Gérer les rôles/serveur » (élévation) ; le retrait (deny) est libre.
 */
export function checkOverwrite(actorPerms: bigint, allow: bigint, deny: bigint): ChannelEditCheck {
  const own = hasBit(actorPerms, ADMINISTRATOR) ? ALL_BITS : actorPerms;
  const critical = FORBIDDEN_FOR_SITE | bitOf('MANAGE_ROLES') | bitOf('MANAGE_GUILD');
  if ((allow & critical) !== 0n)
    return {
      ok: false,
      code: 'droit_critique',
      message: 'Une surcharge de salon ne peut pas accorder Administrateur, Gérer les rôles ni Gérer le serveur.',
    };
  if ((allow & ~own) !== 0n)
    return { ok: false, code: 'escalade_refusee', message: 'Vous ne pouvez pas accorder dans un salon un droit que vous ne possédez pas.' };
  if ((allow & deny) !== 0n) return { ok: false, code: 'allow_deny', message: 'Un même droit ne peut être à la fois autorisé et refusé.' };
  return { ok: true };
}

export interface MovePlanItem {
  id: string;
  position: number;
  parent_id?: string | null;
}

/** Nouvel ordre souhaité (catégorie → ses salons) vers la charge utile de repositionnement, limitée aux éléments qui bougent. */
export function planReorder(
  current: readonly DiscordManagedChannel[],
  desired: readonly { id: string; parentId: string | null }[],
): { ok: true; moves: MovePlanItem[] } | { ok: false; code: string; message: string } {
  const byId = new Map(current.map((c) => [c.id, c]));
  const seen = new Set<string>();
  for (const d of desired) {
    const c = byId.get(d.id);
    if (!c) return { ok: false, code: 'salon_introuvable', message: 'Un salon du nouvel ordre n’existe pas.' };
    if (seen.has(d.id)) return { ok: false, code: 'doublon', message: 'Un salon apparaît deux fois.' };
    seen.add(d.id);
    if (c.type === 4 && d.parentId !== null)
      return { ok: false, code: 'categorie_imbriquee', message: 'Une catégorie ne se range pas dans une catégorie.' };
    if (d.parentId !== null) {
      const parent = byId.get(d.parentId);
      if (parent?.type !== 4)
        return { ok: false, code: 'parent_invalide', message: 'Le parent doit être une catégorie existante.' };
    }
  }
  const moves: MovePlanItem[] = [];
  const counters = new Map<string | null, number>();
  desired.forEach((d) => {
    const c = byId.get(d.id)!;
    const key = d.parentId;
    const pos = counters.get(key) ?? 0;
    counters.set(key, pos + 1);
    if (c.position !== pos || c.parentId !== d.parentId) moves.push({ id: d.id, position: pos, parent_id: d.parentId });
  });
  return { ok: true, moves };
}

/** Salons ayant un lien « sensible » à ne pas supprimer sans confirmation : dernier salon d'une catégorie, salons configurés. */
export function deletionImpact(
  channels: readonly DiscordManagedChannel[],
  id: string,
  configuredChannelIds: readonly string[],
): { children: number; configured: boolean; kind: DiscordManagedChannel['type'] | null } {
  const c = channels.find((x) => x.id === id);
  return {
    children: c?.type === 4 ? channels.filter((x) => x.parentId === id).length : 0,
    configured: configuredChannelIds.includes(id),
    kind: c?.type ?? null,
  };
}
