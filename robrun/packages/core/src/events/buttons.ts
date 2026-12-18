import type { User } from '@robrun/db';
import { policyFor, resolveAccess } from '../access/resolve';
import type { CommandEnv } from '../discord-commands/authorize';
import { operationGear } from '../assets/discord';
import { rateLimit } from '../rate-limit';
import { refreshMemberFromDiscord } from '../sync/members';
import { RESPONSE_LABELS, type EventResponseValue } from './constants';
import { EVENT_ACTIONS, escapeMarkdown, type EventButtonAction } from './embed';
import { getEvent, listParticipants, respondToEvent, type Viewer } from './service';
import { formatParis } from './time';

export interface EventButtonReply {
  ok: boolean;
  title: string;
  text: string;
  /** Vignette validée du catalogue central (briefing seulement), sinon absente. */
  thumbnailUrl?: string;
}

const NOT_MEMBER = 'Vous n’êtes pas (ou plus) membre du serveur : impossible de répondre.';
const UNVERIFIABLE = 'Vos rôles Discord ne peuvent pas être vérifiés pour le moment. Réessayez dans quelques instants.';

/**
 * Clic sur un bouton d'une opération. MÊMES règles que le site : droits et rôles recalculés à chaque clic (`resolveAccess`), débit limité,
 * visibilité par rôles, places sous verrou. Discord injoignable = refus (jamais de privilège par défaut). Réponse toujours privée.
 */
export async function runEventButton(
  env: CommandEnv,
  p: { eventId: string; action: EventButtonAction; discordId: string },
): Promise<EventButtonReply> {
  const rate = await rateLimit(env, `event-btn:${p.discordId}`, 20, 60_000);
  if (!rate.allowed) return { ok: false, title: 'Trop de clics', text: `Patientez ${rate.retryAfterSeconds} s avant de réessayer.` };

  let known: Pick<User, 'id'> | null = await env.prisma.user.findUnique({ where: { discordId: p.discordId }, select: { id: true } });
  if (!known) {
    const outcome = await refreshMemberFromDiscord(env.prisma, env.discord, env.guildId, p.discordId, undefined, env.now);
    if (outcome.status === 'left') return { ok: false, title: 'Accès refusé', text: NOT_MEMBER };
    if (outcome.status === 'unavailable') return { ok: false, title: 'Vérification impossible', text: UNVERIFIABLE };
    known = { id: outcome.user.id };
  }
  const access = await resolveAccess(
    {
      prisma: env.prisma,
      discord: env.discord,
      guildId: env.guildId,
      ownerDiscordIds: env.ownerDiscordIds,
      logger: env.logger,
      now: env.now,
    },
    known.id,
    policyFor(['events.view', 'events.respond', 'events.update'], env.access, {}),
  );
  if (access.status === 'not_in_guild') return { ok: false, title: 'Accès refusé', text: NOT_MEMBER };
  if (access.status === 'unverifiable') return { ok: false, title: 'Vérification impossible', text: UNVERIFIABLE };
  if (!access.permissions.has('events.view') || !access.permissions.has('events.respond'))
    return { ok: false, title: 'Accès refusé', text: 'Vous n’avez pas le droit de répondre aux opérations. Demandez à un administrateur.' };

  const now = env.now();
  const viewer: Viewer = { discordId: p.discordId, roleIds: access.roleIds, permissions: access.permissions, guildId: env.guildId };

  if (p.action === 'l') {
    const [ev, people] = await Promise.all([getEvent(env.prisma, viewer, p.eventId, now), listParticipants(env.prisma, viewer, p.eventId)]);
    if (!ev || !people)
      return { ok: false, title: 'Opération introuvable', text: 'Cette opération n’existe plus ou ne vous est pas ouverte.' };
    const group = (r: EventResponseValue) => people.filter((x) => x.response === r).map((x) => x.name);
    const line = (r: EventResponseValue) => {
      const names = group(r);
      return `**${RESPONSE_LABELS[r]} (${names.length})** : ${names.length ? names.map(escapeMarkdown).join(', ') : '—'}`;
    };
    return { ok: true, title: ev.title, text: [line('PRESENT'), line('MAYBE'), line('ABSENT')].join('\n').slice(0, 3800) };
  }

  if (p.action === 'b') {
    // Briefing : lu pour le membre qui voit l'opération (404 sinon), jamais de budget, d'équipement déclaré ni de noms.
    const ev = await getEvent(env.prisma, viewer, p.eventId, now);
    const plan = ev
      ? await env.prisma.operationPlan.findUnique({ where: { eventId: p.eventId }, select: { briefing: true, lifecycle: true } })
      : null;
    if (!ev || !plan || plan.lifecycle === 'DRAFT')
      return { ok: false, title: 'Opération introuvable', text: 'Cette opération n’existe plus ou ne vous est pas ouverte.' };
    const base = plan.briefing.trim() ? escapeMarkdown(plan.briefing).slice(0, 2800) : 'Aucun briefing n’a encore été rédigé.';
    // Matériel PLANIFIÉ par le responsable (liste de l'opération, jamais l'équipement déclaré des membres ni un budget).
    const gear = await operationGear(env.prisma, p.eventId, env.siteUrl);
    const text = gear.lines.length
      ? `${base}\n\n**Matériel à prévoir**\n${gear.lines.map((l) => `• ${l}`).join('\n')}${gear.total > gear.lines.length ? '\n• …' : ''}`.slice(
          0,
          3800,
        )
      : base;
    return { ok: true, title: `Briefing · ${ev.title}`.slice(0, 250), text, ...(gear.thumbnail ? { thumbnailUrl: gear.thumbnail } : {}) };
  }
  const response: EventResponseValue = EVENT_ACTIONS[p.action];
  const res = await respondToEvent(
    env.prisma,
    { discordId: p.discordId, username: access.user.username, roleIds: access.roleIds, permissions: access.permissions },
    p.eventId,
    response,
    now,
    env.guildId,
  );
  if (res.ok)
    return {
      ok: true,
      title: res.event.title,
      text: `Réponse enregistrée : **${RESPONSE_LABELS[response]}**.\nDébut : ${formatParis(new Date(res.event.startsAt))}.\nVous pouvez changer d’avis avant le début en cliquant sur un autre bouton.`,
    };
  const messages = {
    not_found: ['Opération introuvable', 'Cette opération n’existe plus ou ne vous est pas ouverte.'],
    cancelled: ['Opération annulée', 'Cette opération a été annulée.'],
    started: ['Réponses closes', 'Cette opération a déjà commencé : les réponses sont closes.'],
    full: ['Complet', 'Il n’y a plus de place. Répondez « Incertain » ou réessayez si quelqu’un se désiste.'],
    not_open: ['Inscriptions pas encore ouvertes', 'Le responsable n’a pas encore ouvert les inscriptions de cette opération.'],
    forbidden: ['Accès refusé', 'Vous n’avez pas le droit de répondre aux opérations.'],
  } as const;
  const [title, text] = messages[res.code];
  return { ok: false, title, text };
}
