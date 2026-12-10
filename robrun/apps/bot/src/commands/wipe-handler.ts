import {
  authorizeCommand,
  DENIAL_MESSAGES,
  cancelDeparture,
  checkDeparturePublish,
  getNextDeparture,
  getWipeSettings,
  parseDepartureDateTime,
  planDeparture,
  updateDeparture,
  type CommandEnv,
  type DepartureDto,
  type DepartureResult,
  type DepartureInput,
  type WipeRegion,
} from '@robrun/core';
import { COLOR, FOOTER, errorEmbed, invalidEmbed, plain, reply, warningEmbed, type Embed, type ReplyPayload } from './embeds';
import type { CommandInteractionLike } from './handler';
import { wipeEmbed } from './intel-embeds';

/**
 * `/wipe` : planification du départ collectif du clan (et estimation MetaForge). Règle d'or : AUCUNE de ces sous-commandes ne lance un
 * Wipe ni ne touche aux finances, aux sessions ou aux rôles. Droits recalculés à chaque utilisation (en direct pour planifier,
 * modifier et annuler). Les réponses sont privées ; le message public vient de la synchronisation des opérations.
 */
const NO_RIGHT = DENIAL_MESSAGES.forbidden;
const NOTE = 'Planification uniquement : aucun Wipe n’est lancé et les finances ne changent pas.';
const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

export function departureEmbed(d: DepartureDto, siteUrl: string | null, title = 'Départ collectif — Wipe', note = NOTE): Embed {
  const cancelled = d.status === 'CANCELLED';
  return {
    color: cancelled ? COLOR.neutral : COLOR.brand,
    title: `${cancelled ? '[Annulé] ' : ''}${title}`,
    ...(siteUrl ? { url: `${siteUrl}/operations` } : {}),
    description: d.message ? plain(d.message) : undefined,
    fields: [
      { name: 'Date et heure', value: `<t:${unix(d.startsAt)}:F>`, inline: false },
      { name: 'Départ', value: cancelled ? 'Annulé' : `<t:${unix(d.startsAt)}:R>`, inline: true },
      { name: 'Serveur', value: d.serverName ? plain(d.serverName) : 'À déterminer', inline: true },
      { name: 'Région', value: d.regionLabel, inline: true },
      { name: 'Organisateur', value: plain(d.organizerName), inline: true },
      {
        name: 'Participants',
        value: `Présents : ${d.counts.present} · Incertains : ${d.counts.maybe} · Absents : ${d.counts.absent}`,
        inline: false,
      },
    ],
    footer: { text: `${note} · ${FOOTER}` },
  };
}

const one = (e: Embed): ReplyPayload => reply([e]);

const FAILURES: Record<string, string> = {
  duplicate: 'Un départ collectif est déjà planifié. Modifiez-le avec `/wipe modifier` ou annulez-le avec `/wipe annuler`.',
  not_found: 'Aucun départ collectif n’est planifié pour le moment.',
  conflict: 'Le départ a été modifié entre-temps. Relancez la commande.',
  started: 'Ce départ a déjà commencé : il ne peut plus être modifié.',
  cancelled: 'Ce départ est déjà annulé.',
  organizer_unknown: 'Organisateur introuvable.',
  forbidden: NO_RIGHT,
};

function failure(r: Extract<DepartureResult, { ok: false }>): ReplyPayload {
  if (r.code === 'invalid') return one(invalidEmbed(r.issues));
  return one(errorEmbed(FAILURES[r.code] ?? 'Action impossible.'));
}

const clearsServer = (v: string) => ['aucun', 'aucune', '-', 'a determiner', 'à déterminer'].includes(v.trim().toLowerCase());

export async function runWipeCommand(
  env: CommandEnv,
  i: CommandInteractionLike,
  perms: ReadonlySet<string>,
  send: (p: ReplyPayload) => Promise<void>,
): Promise<void> {
  const sub = i.option.subcommand?.() ?? 'estimation';
  if (sub === 'estimation') {
    return send(one(await wipeEmbed(env)));
  }
  if (sub === 'infos') {
    if (!perms.has('events.view') && !perms.has('departures.plan')) return i.editReply(one(errorEmbed(NO_RIGHT)));
    const next = await getNextDeparture(env.prisma, env.now());
    if (!next)
      return send(
        one({
          color: COLOR.neutral,
          title: 'Départ collectif',
          description: 'Aucun départ collectif n’est planifié pour le moment.',
          footer: { text: FOOTER },
        }),
      );
    return send(one(departureEmbed(next, env.siteUrl)));
  }
  if (sub !== 'planifier' && sub !== 'modifier' && sub !== 'annuler') return i.editReply(one(errorEmbed('Sous-commande inconnue.')));

  // Écritures : droit recalculé EN DIRECT (jamais depuis le cache).
  const auth = await authorizeCommand(env, 'wipe', i.user.id, { fresh: true, countRate: false });
  if (!auth.ok) return i.editReply(one(errorEmbed(auth.message)));
  if (!auth.actor.permissions.has('departures.plan'))
    return i.editReply(one(errorEmbed('La planification du départ collectif est réservée aux membres autorisés par les administrateurs.')));
  const ctx = { perms: auth.actor.permissions, guildId: env.guildId };
  const actor = { discordId: auth.actor.discordId, username: auth.actor.username };
  const now = env.now();

  if (sub === 'annuler') {
    if (i.option.boolean('confirmer') !== true)
      return i.editReply(one(warningEmbed('Pour annuler, relancez la commande avec `confirmer: True`.', 'Annulation non confirmée')));
    const next = await getNextDeparture(env.prisma, now);
    if (!next) return i.editReply(failure({ ok: false, code: 'not_found' }));
    const r = await cancelDeparture(env.prisma, actor, next.eventId, next.version, now, ctx);
    if (!r.ok) return i.editReply(failure(r));
    return i.editReply(one(departureEmbed(r.departure, env.siteUrl, 'Départ collectif annulé', 'Les participants sont prévenus. ' + NOTE)));
  }

  if (sub === 'planifier') {
    const when = parseDepartureDateTime(i.option.string('date'), i.option.string('heure'), null);
    if (!when.ok) return i.editReply(one(errorEmbed(when.message, 'Date ou heure invalide')));
    const server = i.option.string('serveur');
    const region = (i.option.string('region') === 'NA' ? 'NA' : 'EU') satisfies WipeRegion;
    const roleId = i.option.role?.('role') ?? null;
    const settings = await getWipeSettings(env.prisma);
    let note = NOTE;
    if (settings.channelId) {
      const check = await checkDeparturePublish(env.discord, env.guildId, settings.channelId, roleId);
      if (!check.ok) return i.editReply(one(errorEmbed(check.message, 'Publication impossible')));
    } else note = 'Aucun salon de publication n’est configuré : le départ est enregistré sans message Discord. ' + NOTE;
    const input: DepartureInput = {
      startsAt: when.date,
      serverName: server && !clearsServer(server) ? server : null,
      region,
      message: i.option.string('message') ?? '',
      mentionRoleId: roleId,
    };
    const r = await planDeparture(env.prisma, actor, input, now, { ...ctx, discordChannelId: settings.channelId });
    if (!r.ok) return i.editReply(failure(r));
    return i.editReply(one(departureEmbed(r.departure, env.siteUrl, 'Départ collectif planifié', note)));
  }

  // modifier
  const next = await getNextDeparture(env.prisma, now);
  if (!next) return i.editReply(failure({ ok: false, code: 'not_found' }));
  const patch: Partial<DepartureInput> = {};
  const date = i.option.string('date');
  const time = i.option.string('heure');
  if (date !== null || time !== null) {
    const when = parseDepartureDateTime(date, time, new Date(next.startsAt));
    if (!when.ok) return i.editReply(one(errorEmbed(when.message, 'Date ou heure invalide')));
    patch.startsAt = when.date;
  }
  const server = i.option.string('serveur');
  if (server !== null) patch.serverName = clearsServer(server) ? null : server;
  const region = i.option.string('region');
  if (region === 'EU' || region === 'NA') patch.region = region;
  const message = i.option.string('message');
  if (message !== null) patch.message = message;
  if (Object.keys(patch).length === 0)
    return i.editReply(
      one(warningEmbed('Indiquez au moins une modification : date, heure, serveur, région ou message.', 'Rien à modifier')),
    );
  const r = await updateDeparture(env.prisma, actor, next.eventId, next.version, patch, now, ctx);
  if (!r.ok) return i.editReply(failure(r));
  return i.editReply(
    one(departureEmbed(r.departure, env.siteUrl, 'Départ collectif modifié', 'Le message Discord est mis à jour automatiquement. ' + NOTE)),
  );
}
