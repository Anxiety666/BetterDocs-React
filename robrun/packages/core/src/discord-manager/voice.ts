import { z } from 'zod';
import { writeAudit } from '../audit';
import { failure, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { escapeMarkdown } from '../events/embed';
import { isSnowflake } from '../discord/snowflake';
import { bannerImage } from '../discord/icon-thumb';
import { bitOf, hasBit, parseBits } from './bits';

/** Salons vocaux temporaires (13.7.5). Le propriétaire agit par le bot (nom, limite, verrou, transfert, expulsion) : AUCUN droit Discord de gestion ne lui est donné. */
export const voiceInputSchema = z
  .object({
    enabled: z.boolean(),
    triggerChannelId: z.string().nullable(),
    categoryId: z.string().nullable(),
    nameTemplate: z.string().trim().min(2).max(60),
    defaultLimit: z.number().int().min(0).max(99),
    maxLimit: z.number().int().min(2).max(99),
    deleteWhenEmpty: z.boolean(),
    emptyDelaySec: z.number().int().min(10).max(3600),
  })
  .strict();
export type VoiceInput = z.infer<typeof voiceInputSchema>;
export const VOICE_BUTTON = 'vox';
export const MAX_NAME = 50;

const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
export function renderVoiceName(template: string, pseudo: string): string {
  const name = clean(template.replace(/\{pseudo\}/g, clean(pseudo)).replace(/@/g, '＠')).slice(0, MAX_NAME);
  return name.length >= 2 ? name : 'Salon vocal';
}

export async function getVoiceConfig(prisma: CenterDeps['prisma']) {
  const r = await prisma.tempVoiceConfig.findUnique({ where: { id: 'voice' } });
  return {
    enabled: r?.enabled ?? false,
    triggerChannelId: r?.triggerChannelId ?? null,
    categoryId: r?.categoryId ?? null,
    nameTemplate: r?.nameTemplate ?? 'Salon de {pseudo}',
    defaultLimit: r?.defaultLimit ?? 0,
    maxLimit: r?.maxLimit ?? 25,
    deleteWhenEmpty: r?.deleteWhenEmpty ?? true,
    emptyDelaySec: r?.emptyDelaySec ?? 30,
  };
}

export async function saveVoiceConfig(
  deps: CenterDeps,
  viewer: { userId: string; discordId: string; username: string; ip?: string | null },
  input: VoiceInput,
): Promise<{ ok: true } | CenterFailure> {
  const channels = await deps.discord.listManagedChannels(deps.guildId);
  if (input.triggerChannelId !== null && !channels.some((c) => c.id === input.triggerChannelId && c.type === 2))
    return failure(422, 'salon_invalide', 'Le salon déclencheur doit être un salon vocal existant.');
  if (input.categoryId !== null && !channels.some((c) => c.id === input.categoryId && c.type === 4))
    return failure(422, 'categorie_invalide', 'La catégorie doit exister.');
  if (input.defaultLimit > input.maxLimit) return failure(422, 'limite_invalide', 'La limite par défaut dépasse la limite maximale.');
  await deps.prisma.$transaction(async (tx) => {
    const data = { ...input, updatedBy: viewer.userId };
    await tx.tempVoiceConfig.upsert({ where: { id: 'voice' }, update: data, create: { id: 'voice', ...data } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.voice.save',
      actorDiscordId: viewer.discordId,
      actorName: viewer.username,
      ip: viewer.ip ?? null,
      targetType: 'voice',
    });
  });
  return { ok: true };
}

/**
 * Un membre rejoint le salon déclencheur : un salon à son nom est créé (un seul actif par propriétaire) et il y est déplacé.
 * Le salon n'accorde au propriétaire qu'un accès de base ; @everyone garde le comportement de la catégorie.
 */
const joining = new Map<string, Promise<unknown>>();

export async function onTriggerJoin(
  deps: CenterDeps,
  member: { discordId: string; displayName: string },
): Promise<{ ok: true; channelId: string; reused: boolean } | CenterFailure> {
  // Une seule création à la fois par membre (rafale d'événements vocaux) : les suivantes attendent puis retrouvent le salon existant.
  const prev = joining.get(member.discordId) ?? Promise.resolve();
  const run = prev.then(() => joinOnce(deps, member));
  const tail = run.catch(() => undefined);
  joining.set(member.discordId, tail);
  void tail.then(() => joining.get(member.discordId) === tail && joining.delete(member.discordId));
  return run;
}

async function joinOnce(
  deps: CenterDeps,
  member: { discordId: string; displayName: string },
): Promise<{ ok: true; channelId: string; reused: boolean } | CenterFailure> {
  if (!isSnowflake(member.discordId)) return failure(422, 'membre_invalide', 'Identifiant invalide.');
  const cfg = await getVoiceConfig(deps.prisma);
  if (!cfg.enabled || !cfg.triggerChannelId) return failure(409, 'module_desactive', 'Les salons vocaux temporaires sont désactivés.');
  const existing = await deps.prisma.tempVoiceChannel.findFirst({ where: { ownerDiscordId: member.discordId } });
  if (existing) {
    await deps.discord
      .moveMemberVoice(deps.guildId, member.discordId, existing.channelId, 'EL ZOBIUM · retour dans son salon vocal')
      .catch(() => undefined);
    return { ok: true, channelId: existing.channelId, reused: true };
  }
  const created = await deps.discord.createChannel(
    deps.guildId,
    {
      name: renderVoiceName(cfg.nameTemplate, member.displayName),
      type: 2,
      parent_id: cfg.categoryId,
      user_limit: cfg.defaultLimit,
    },
    'EL ZOBIUM · salon vocal temporaire',
  );
  try {
    await deps.prisma.tempVoiceChannel.create({ data: { channelId: created.id, ownerDiscordId: member.discordId } });
  } catch (e) {
    await deps.discord.deleteChannel(created.id, 'EL ZOBIUM · échec d’enregistrement du salon vocal').catch(() => undefined);
    // Index unique en base : un autre déclenchement (autre processus) a gagné la course → on réutilise SON salon.
    if ((e as { code?: unknown }).code === 'P2002') {
      const winner = await deps.prisma.tempVoiceChannel.findFirst({ where: { ownerDiscordId: member.discordId } });
      if (winner) {
        await deps.discord
          .moveMemberVoice(deps.guildId, member.discordId, winner.channelId, 'EL ZOBIUM · retour dans son salon vocal')
          .catch(() => undefined);
        return { ok: true, channelId: winner.channelId, reused: true };
      }
    }
    return failure(500, 'enregistrement_impossible', 'Le salon vocal n’a pas pu être enregistré.');
  }
  await deps.discord
    .moveMemberVoice(deps.guildId, member.discordId, created.id, 'EL ZOBIUM · salon vocal temporaire')
    .catch(() => undefined);
  return { ok: true, channelId: created.id, reused: false };
}

export type VoiceAction =
  | { kind: 'rename'; name: string }
  | { kind: 'limit'; limit: number }
  | { kind: 'lock'; locked: boolean }
  | { kind: 'transfer'; toDiscordId: string }
  | { kind: 'kick'; targetDiscordId: string };

/**
 * Action du propriétaire sur SON salon. `inChannel` = membres actuellement dans le salon (état vocal tenu par le bot) : un transfert ou une
 * expulsion ne vise que quelqu'un qui s'y trouve ; le propriétaire ne peut jamais s'expulser ni expulser quelqu'un d'ailleurs.
 */
export async function ownerAction(
  deps: CenterDeps,
  p: { channelId: string; actorDiscordId: string; inChannel: string[]; action: VoiceAction },
): Promise<{ ok: true } | CenterFailure> {
  if (!isSnowflake(p.channelId)) return failure(422, 'salon_invalide', 'Identifiant invalide.');
  const row = await deps.prisma.tempVoiceChannel.findUnique({ where: { channelId: p.channelId } });
  if (!row) return failure(404, 'salon_introuvable', 'Ce salon n’est pas un salon vocal temporaire.');
  if (row.ownerDiscordId !== p.actorDiscordId) return failure(403, 'pas_proprietaire', 'Seul le propriétaire du salon peut faire cela.');
  const cfg = await getVoiceConfig(deps.prisma);
  const a = p.action;
  const reason = 'EL ZOBIUM · salon vocal temporaire';
  if (a.kind === 'rename') {
    const name = renderVoiceName(a.name, '');
    if (name === 'Salon vocal' && clean(a.name).length < 2) return failure(422, 'nom_invalide', 'Nom trop court.');
    await deps.discord.modifyChannel(p.channelId, { name }, reason);
  } else if (a.kind === 'limit') {
    if (a.limit < 0 || a.limit > cfg.maxLimit)
      return failure(422, 'limite_invalide', `La limite doit être comprise entre 0 et ${cfg.maxLimit}.`);
    await deps.discord.modifyChannel(p.channelId, { user_limit: a.limit }, reason);
  } else if (a.kind === 'lock') {
    const connect = bitOf('CONNECT');
    await deps.discord.setChannelOverwrite(
      p.channelId,
      deps.guildId,
      { type: 0, allow: '0', deny: a.locked ? String(connect) : '0' },
      reason,
    );
  } else if (a.kind === 'transfer') {
    if (!isSnowflake(a.toDiscordId) || a.toDiscordId === p.actorDiscordId || !p.inChannel.includes(a.toDiscordId))
      return failure(422, 'cible_invalide', 'Le nouveau propriétaire doit être présent dans le salon.');
    const taken = await deps.prisma.tempVoiceChannel.findFirst({ where: { ownerDiscordId: a.toDiscordId } });
    if (taken) return failure(409, 'deja_proprietaire', 'Cette personne possède déjà un salon vocal temporaire.');
    try {
      await deps.prisma.tempVoiceChannel.update({ where: { channelId: p.channelId }, data: { ownerDiscordId: a.toDiscordId } });
    } catch (e) {
      if ((e as { code?: unknown }).code === 'P2002')
        return failure(409, 'deja_proprietaire', 'Cette personne possède déjà un salon vocal temporaire.');
      throw e;
    }
  } else {
    if (!isSnowflake(a.targetDiscordId) || a.targetDiscordId === p.actorDiscordId || !p.inChannel.includes(a.targetDiscordId))
      return failure(422, 'cible_invalide', 'Cette personne n’est pas dans votre salon.');
    // Jamais de déconnexion d'un membre de rang supérieur ou qui modère le vocal.
    const [roles, target, owner] = await Promise.all([
      deps.discord.getGuildRoles(deps.guildId),
      deps.discord.getGuildMember(deps.guildId, a.targetDiscordId),
      deps.discord.getGuildMember(deps.guildId, p.actorDiscordId),
    ]);
    const top = (m: { roles: string[] } | null) =>
      Math.max(-1, ...(m?.roles ?? []).map((id) => roles.find((r) => r.id === id)?.position ?? -1));
    const mask = (m: { roles: string[] } | null) =>
      (m?.roles ?? []).reduce((acc, id) => acc | parseBits(roles.find((r) => r.id === id)?.permissions), 0n);
    if (!target || top(target) > top(owner) || hasBit(mask(target), bitOf('MOVE_MEMBERS')) || hasBit(mask(target), bitOf('ADMINISTRATOR')))
      return failure(403, 'cible_superieure', 'Vous ne pouvez pas déconnecter ce membre.');
    await deps.discord.moveMemberVoice(deps.guildId, a.targetDiscordId, null, reason);
  }
  return { ok: true };
}

/** Panneau de commandes envoyé dans le salon (boutons réservés au propriétaire, revérifiés à chaque clic ; le salon est dans l'identifiant). */
export function voicePanelBody(ownerName: string, channelId: string, siteUrl?: string | null) {
  const image = bannerImage(siteUrl ?? null, 'vocal');
  const id = (a: string) => `${VOICE_BUTTON}:${a}:${channelId}`;
  return {
    embeds: [
      {
        title: 'Votre salon vocal',
        description: `Propriétaire : ${escapeMarkdown(ownerName)}. Le salon disparaît quand il est vide.`.slice(0, 500),
        color: 0x3fa7a0,
        ...(image ? { image } : {}),
      },
    ],
    allowed_mentions: { parse: [] as 'everyone'[], roles: [] as string[], users: [] as string[] },
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 2, label: 'Verrouiller', custom_id: id('lock') },
          { type: 2, style: 2, label: 'Déverrouiller', custom_id: id('unlock') },
          { type: 2, style: 2, label: 'Limite…', custom_id: id('limit') },
          { type: 2, style: 2, label: 'Renommer…', custom_id: id('rename') },
          { type: 2, style: 1, label: 'Gérer…', custom_id: id('manage') },
        ],
      },
    ],
  };
}

/**
 * Balayage périodique (boucle du bot) : `occupancy` = nombre de personnes par salon vocal d'après l'état tenu par le bot. Un salon vide
 * depuis plus de `emptyDelaySec` est supprimé ; une ligne dont le salon n'existe plus est retirée ; un salon occupé remet son compteur à zéro.
 */
export async function sweepTempVoice(
  deps: CenterDeps,
  occupancy: ReadonlyMap<string, number>,
  existingChannelIds: ReadonlySet<string>,
): Promise<{ deleted: string[]; forgotten: string[] }> {
  const cfg = await getVoiceConfig(deps.prisma);
  const rows = await deps.prisma.tempVoiceChannel.findMany({ take: 1000 });
  const now = deps.now();
  const out = { deleted: [] as string[], forgotten: [] as string[] };
  for (const r of rows) {
    if (!existingChannelIds.has(r.channelId)) {
      await deps.prisma.tempVoiceChannel.deleteMany({ where: { channelId: r.channelId } });
      out.forgotten.push(r.channelId);
      continue;
    }
    const count = occupancy.get(r.channelId) ?? 0;
    if (count > 0) {
      if (r.emptySince) await deps.prisma.tempVoiceChannel.update({ where: { channelId: r.channelId }, data: { emptySince: null } });
      continue;
    }
    if (!r.emptySince) {
      await deps.prisma.tempVoiceChannel.update({ where: { channelId: r.channelId }, data: { emptySince: now } });
      continue;
    }
    if (cfg.deleteWhenEmpty && now.getTime() - r.emptySince.getTime() >= cfg.emptyDelaySec * 1000) {
      try {
        await deps.discord.deleteChannel(r.channelId, 'EL ZOBIUM · salon vocal temporaire vide');
        await deps.prisma.tempVoiceChannel.deleteMany({ where: { channelId: r.channelId } });
        out.deleted.push(r.channelId);
      } catch {
        // Discord injoignable ou droit retiré : réessayé au prochain passage.
      }
    }
  }
  return out;
}
