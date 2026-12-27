import {
  bump,
  buildWelcomeBody,
  getVoiceConfig,
  getWelcomeConfig,
  onTriggerJoin,
  setDaily,
  startOnboarding,
  sweepTempVoice,
  voicePanelBody,
  purgeOldStats,
  type CenterDeps,
  type Logger,
} from '@robrun/core';
import type { PrismaClient } from '@robrun/db';
import type { VoiceView } from './interactions';

/**
 * Passerelle du SERVER MANAGER (13.7.5), côté bot : paquets bruts de la connexion officielle seulement.
 *  - vocal : état tenu en mémoire (jamais écrit), salon déclencheur → salon temporaire, minutes cumulées par salon ;
 *  - messages : un COMPTEUR par salon (jamais le contenu, l'auteur ni les pièces jointes ; les robots sont ignorés) ;
 *  - arrivées/départs : compteurs, message d'accueil et départ, début du parcours d'intégration.
 * L'occupation vocale est « inconnue » après une coupure : aucun salon n'est supprimé tant qu'elle n'est pas rétablie.
 */
interface Packet {
  t?: string | null;
  d?: unknown;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): string | null => (typeof v === 'string' && /^\d{17,20}$/.test(v) ? v : null);

export function startManagerGateway(p: { deps: CenterDeps; prisma: PrismaClient; logger: Logger; now?: () => Date }): VoiceView & {
  onPacket(packet: Packet): void;
  markUnknown(): void;
  sweepOnce(): Promise<void>;
  flushOnce(): Promise<void>;
  stop(): void;
} {
  const now = p.now ?? (() => new Date());
  const inChannel = new Map<string, Set<string>>(); // salon → membres
  const userChannel = new Map<string, { channelId: string; since: number }>();
  let known = false;
  let stopped = false;
  const messages = new Map<string, number>();
  const minutes = new Map<string, number>();
  let triggerCache: { at: number; channelId: string | null; enabled: boolean } = { at: 0, channelId: null, enabled: false };

  async function trigger(): Promise<{ channelId: string | null; enabled: boolean }> {
    if (Date.now() - triggerCache.at < 10_000) return triggerCache;
    try {
      const cfg = await getVoiceConfig(p.prisma);
      triggerCache = { at: Date.now(), channelId: cfg.triggerChannelId, enabled: cfg.enabled };
    } catch {
      triggerCache = { at: Date.now(), channelId: null, enabled: false };
    }
    return triggerCache;
  }

  function leave(userId: string): void {
    const cur = userChannel.get(userId);
    if (!cur) return;
    userChannel.delete(userId);
    const set = inChannel.get(cur.channelId);
    set?.delete(userId);
    if (set?.size === 0) inChannel.delete(cur.channelId);
    const mins = Math.floor((now().getTime() - cur.since) / 60_000);
    if (mins > 0) minutes.set(cur.channelId, (minutes.get(cur.channelId) ?? 0) + mins);
  }

  function enter(userId: string, channelId: string): void {
    const cur = userChannel.get(userId);
    if (cur?.channelId === channelId) return;
    leave(userId);
    userChannel.set(userId, { channelId, since: now().getTime() });
    const set = inChannel.get(channelId) ?? new Set<string>();
    set.add(userId);
    inChannel.set(channelId, set);
  }

  async function voiceUpdate(d: Record<string, unknown>): Promise<void> {
    const userId = str(d.user_id);
    if (!userId || str(d.guild_id) !== p.deps.guildId) return;
    const member = isRec(d.member) ? d.member : {};
    const user = isRec(member.user) ? member.user : {};
    if (user.bot === true) return;
    const channelId = str(d.channel_id);
    if (!channelId) return leave(userId);
    enter(userId, channelId);
    const t = await trigger();
    if (!t.enabled || t.channelId !== channelId) return;
    const displayName =
      (typeof member.nick === 'string' && member.nick) ||
      (typeof user.global_name === 'string' && user.global_name) ||
      (typeof user.username === 'string' && user.username) ||
      'membre';
    const r = await onTriggerJoin(p.deps, { discordId: userId, displayName });
    if (!r.ok) return void p.logger.warn('Salon vocal temporaire non créé', { code: r.code });
    if (!r.reused) {
      enter(userId, r.channelId);
      await p.deps.discord
        .createMessage(r.channelId, voicePanelBody(displayName, r.channelId, p.deps.siteUrl) as never, `vox:${r.channelId}`)
        .catch((error: unknown) => p.logger.warn('Panneau du salon vocal non publié', { error }));
    }
  }

  async function memberEvent(kind: 'add' | 'remove', d: Record<string, unknown>): Promise<void> {
    if (str(d.guild_id) !== p.deps.guildId) return;
    const user = isRec(d.user) ? d.user : {};
    const userId = str(user.id);
    if (!userId || user.bot === true) return;
    const at = now();
    await bump(p.prisma, kind === 'add' ? 'join' : 'leave', 'guild', at).catch(() => undefined);
    const count = await p.prisma.user.count({ where: { inGuild: true } });
    await setDaily(p.prisma, 'members', 'guild', at, Math.max(0, count + (kind === 'add' ? 1 : 0))).catch(() => undefined);
    const cfg = await getWelcomeConfig(p.prisma);
    if (!cfg.enabled) return;
    const name =
      (typeof user.global_name === 'string' && user.global_name) || (typeof user.username === 'string' && user.username) || 'membre';
    if (kind === 'add') await startOnboarding(p.prisma, userId).catch(() => undefined);
    const channelId = kind === 'add' ? cfg.welcomeChannelId : cfg.leaveEnabled ? cfg.leaveChannelId : null;
    if (!channelId) return;
    const guild = await p.deps.discord.getGuildInfo(p.deps.guildId).catch(() => null);
    const body = buildWelcomeBody(
      kind === 'add' ? cfg.welcomeMessage : cfg.leaveMessage,
      {
        memberName: name,
        guildName: guild?.name ?? 'le serveur',
        memberCount: Math.max(1, count + (kind === 'add' ? 1 : 0)),
        now: at,
        ...(p.deps.siteUrl ? { siteUrl: p.deps.siteUrl } : {}),
      },
      kind === 'add' ? 'welcome' : 'leave',
    );
    await p.deps.discord
      .createMessage(channelId, body, `${kind === 'add' ? 'w' : 'l'}:${userId}:${Math.floor(at.getTime() / 60_000)}`)
      .catch((error: unknown) => p.logger.warn('Message d’accueil ou de départ non publié', { error }));
  }

  function onPacket(packet: Packet): void {
    if (stopped || !packet.t || !isRec(packet.d)) return;
    const d = packet.d;
    const run = (job: Promise<void>) => void job.catch((error: unknown) => p.logger.warn('Événement du SERVER MANAGER ignoré', { error }));
    switch (packet.t) {
      case 'GUILD_CREATE': {
        if (str(d.id) !== p.deps.guildId) return;
        inChannel.clear();
        userChannel.clear();
        const states = Array.isArray(d.voice_states) ? d.voice_states : [];
        for (const s of states) {
          if (!isRec(s)) continue;
          const u = str(s.user_id);
          const c = str(s.channel_id);
          if (u && c) enter(u, c);
        }
        known = true;
        return;
      }
      case 'VOICE_STATE_UPDATE':
        return run(voiceUpdate(d));
      case 'MESSAGE_CREATE': {
        const author = isRec(d.author) ? d.author : {};
        const channelId = str(d.channel_id);
        if (str(d.guild_id) !== p.deps.guildId || !channelId || author.bot === true || typeof d.webhook_id === 'string') return;
        if (messages.size < 2000 || messages.has(channelId)) messages.set(channelId, (messages.get(channelId) ?? 0) + 1);
        return;
      }
      case 'GUILD_MEMBER_ADD':
        return run(memberEvent('add', d));
      case 'GUILD_MEMBER_REMOVE':
        return run(memberEvent('remove', d));
      default:
    }
  }

  async function flushOnce(): Promise<void> {
    const at = now();
    const batchM = [...messages];
    messages.clear();
    const batchV = [...minutes];
    minutes.clear();
    for (const [channelId, n] of batchM) await bump(p.prisma, 'messages', channelId, at, n).catch(() => undefined);
    for (const [channelId, n] of batchV) await bump(p.prisma, 'voice_minutes', channelId, at, n).catch(() => undefined);
  }

  async function sweepOnce(): Promise<void> {
    if (!known) return; // occupation inconnue : on ne supprime jamais un salon sur une hypothèse
    const channels = await p.deps.discord.listManagedChannels(p.deps.guildId);
    const occupancy = new Map([...inChannel].map(([c, set]) => [c, set.size] as const));
    await sweepTempVoice(p.deps, occupancy, new Set(channels.map((c) => c.id)));
    if (now().getUTCMinutes() === 0) await purgeOldStats(p.prisma, now()).catch(() => undefined);
  }

  const flusher = setInterval(() => void flushOnce(), 30_000);
  flusher.unref();
  const sweeper = setInterval(
    () => void sweepOnce().catch((error: unknown) => p.logger.warn('Balayage des salons vocaux impossible', { error })),
    30_000,
  );
  sweeper.unref();

  return {
    membersIn: (channelId) => [...(inChannel.get(channelId) ?? [])],
    onPacket,
    markUnknown: () => {
      known = false;
    },
    sweepOnce,
    flushOnce,
    stop: () => {
      stopped = true;
      clearInterval(flusher);
      clearInterval(sweeper);
    },
  };
}
