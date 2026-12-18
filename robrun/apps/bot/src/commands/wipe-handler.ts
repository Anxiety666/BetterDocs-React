import { explainDiscordError } from './discord-errors';
import {
  PUBLICATION_ERRORS,
  announceDeparture,
  operationGear,
  authorizeCommand,
  discordMessageLink,
  processEventDiscordQueue,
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
import {
  COLOR,
  FOOTER,
  errorEmbed,
  invalidEmbed,
  plain,
  reply,
  warningEmbed,
  type ActionRow,
  type Embed,
  type ReplyPayload,
} from './embeds';
import { callout, headline, nextStep } from './design';
import type { ButtonInteractionLike, CommandInteractionLike } from './handler';
import { wipeEmbed } from './intel-embeds';

/**
 * `/wipe` : planification du départ collectif du clan (et estimation MetaForge). Règle d'or : AUCUNE de ces sous-commandes ne lance un
 * Wipe ni ne touche aux finances, aux sessions ou aux rôles. Droits recalculés à chaque utilisation (en direct pour planifier,
 * modifier et annuler). Les réponses sont privées ; le message public vient de la synchronisation des opérations.
 */
const NO_RIGHT = DENIAL_MESSAGES.forbidden;
const NOTE = 'Planification uniquement : aucun Wipe n’est lancé et les finances ne changent pas.';
const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

function departureEmbed(d: DepartureDto, siteUrl: string | null, title = 'Départ collectif — Wipe', note = NOTE): Embed {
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
          title: headline('wipe', 'Départ collectif'),
          description: `${callout('help', 'Aucun départ collectif n’est planifié pour le moment.')}\n${nextStep('Un responsable peut en créer un avec `/wipe planifier`.')}`,
          footer: { text: FOOTER },
        }),
      );
    const emb = departureEmbed(next, env.siteUrl);
    const gear = await operationGear(env.prisma, next.eventId, env.siteUrl);
    if (gear.lines.length)
      emb.fields = [
        ...(emb.fields ?? []),
        {
          name: 'Matériel à prévoir',
          value:
            gear.lines
              .map((l) => `• ${l}`)
              .join('\n')
              .slice(0, 1000) + (gear.total > gear.lines.length ? '\n• …' : ''),
          inline: false,
        },
      ];
    if (gear.thumbnail) emb.thumbnail = { url: gear.thumbnail };
    return send(one(emb));
  }
  if (sub !== 'planifier' && sub !== 'modifier' && sub !== 'annuler' && sub !== 'annoncer')
    return i.editReply(one(errorEmbed('Sous-commande inconnue.')));

  // Écritures : droit recalculé EN DIRECT (jamais depuis le cache).
  const auth = await authorizeCommand(env, 'wipe', i.user.id, { fresh: true, countRate: false });
  if (!auth.ok) return i.editReply(one(errorEmbed(auth.message)));
  if (!auth.actor.permissions.has('departures.plan'))
    return i.editReply(one(errorEmbed('La planification du départ collectif est réservée aux membres autorisés par les administrateurs.')));
  const ctx = { perms: auth.actor.permissions, guildId: env.guildId };
  const actor = { discordId: auth.actor.discordId, username: auth.actor.username };
  const now = env.now();

  if (sub === 'annoncer') return previewAnnouncement(env, i, ctx.perms);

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

// ------------------------------------------------------------------ /wipe annoncer : aperçu, confirmation, lien

const WIPE_ANNOUNCE_PREFIX = 'wpa';
const SNOWFLAKE = /^\d{17,20}$/;
const CUID = /^[A-Za-z0-9_-]{10,40}$/;

export function parseWipeAnnounceCid(
  cid: string,
): { action: 'ok'; userId: string; eventId: string; channelId: string } | { action: 'no'; userId: string } | null {
  const [prefix, action, userId, eventId, channelId] = cid.split(':');
  if (prefix !== WIPE_ANNOUNCE_PREFIX || !userId || !SNOWFLAKE.test(userId)) return null;
  if (action === 'no') return { action: 'no', userId };
  if (action === 'ok' && eventId && channelId && CUID.test(eventId) && SNOWFLAKE.test(channelId))
    return { action: 'ok', userId, eventId, channelId };
  return null;
}

const ANNOUNCE_FAILURES: Record<string, string> = {
  forbidden: 'La planification du départ collectif est réservée aux membres autorisés par les administrateurs.',
  not_found: FAILURES.not_found!,
  cancelled: FAILURES.cancelled!,
  started: FAILURES.started!,
  invalid_channel: 'Salon invalide.',
  channel_conflict: 'Le départ est déjà publié dans un autre salon : il n’est jamais republié (pas de doublon).',
  conflict: FAILURES.conflict!,
};

const messageLink = (env: CommandEnv, d: DepartureDto) => discordMessageLink(env.guildId, d.publication.channelId, d.publication.messageId);

async function previewAnnouncement(env: CommandEnv, i: CommandInteractionLike, perms: ReadonlySet<string>): Promise<void> {
  void perms;
  const now = env.now();
  const next = await getNextDeparture(env.prisma, now);
  if (!next) return i.editReply(failure({ ok: false, code: 'not_found' }));
  const pub = next.publication;
  const link = messageLink(env, next);
  if (pub.state === 'PUBLISHED')
    return i.editReply(
      one({
        color: COLOR.success,
        title: headline('wipe', 'Départ déjà publié'),
        description: `${link ? `[Ouvrir le message](${link})` : 'Le message est publié.'}\nLes inscriptions et les modifications y sont reportées automatiquement : aucune nouvelle publication n’est nécessaire.`,
        footer: { text: FOOTER },
      }),
    );
  if (pub.state === 'PENDING')
    return i.editReply(
      one(
        warningEmbed(
          'La publication est déjà en attente : le bot envoie le message dans un instant. Relancez `/wipe infos` pour voir le résultat.',
          'Publication en attente',
        ),
      ),
    );
  const settings = await getWipeSettings(env.prisma);
  const channelId = i.option.channel?.('salon') ?? pub.channelId ?? settings.channelId;
  if (!channelId)
    return i.editReply(
      one(errorEmbed('Aucun salon n’est configuré pour les départs : indiquez-le avec l’option `salon`.', 'Salon manquant')),
    );
  const check = await checkDeparturePublish(env.discord, env.guildId, channelId, next.mentionRoleId);
  if (!check.ok) return i.editReply(one(errorEmbed(check.message, 'Publication impossible')));
  const retry = pub.state === 'ERROR';
  const preview = departureEmbed(
    next,
    env.siteUrl,
    retry ? 'Aperçu — relancer la publication' : 'Aperçu — annonce du départ collectif',
    'Rien n’est publié tant que vous n’avez pas confirmé. ' + NOTE,
  );
  preview.fields = [
    ...(preview.fields ?? []),
    { name: 'Salon de publication', value: `<#${channelId}>`, inline: true },
    { name: 'Rôle notifié', value: next.mentionRoleId ? `<@&${next.mentionRoleId}> (une seule fois)` : 'Aucun', inline: true },
    {
      name: 'Statut',
      value: retry ? `En erreur : ${PUBLICATION_ERRORS[pub.lastError ?? ''] ?? PUBLICATION_ERRORS.unknown!}` : 'Non publié',
      inline: true,
    },
  ];
  const row: ActionRow = {
    type: 1,
    components: [
      {
        type: 2,
        style: 3,
        label: retry ? 'Relancer l’envoi' : 'Publier sur Discord',
        custom_id: `${WIPE_ANNOUNCE_PREFIX}:ok:${i.user.id}:${next.eventId}:${channelId}`,
      },
      { type: 2, style: 2, label: 'Annuler', custom_id: `${WIPE_ANNOUNCE_PREFIX}:no:${i.user.id}` },
    ],
  };
  return i.editReply(reply([preview], [row]));
}

/** Bouton de confirmation : droits recalculés EN DIRECT, publication recontrôlée, envoi immédiat, lien du message. */
export async function handleWipeAnnounceButton(
  env: CommandEnv,
  i: ButtonInteractionLike,
  cid: NonNullable<ReturnType<typeof parseWipeAnnounceCid>>,
): Promise<void> {
  try {
    await i.deferUpdate();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return;
  }
  // Toute erreur après l'accusé de réception (Discord, base) est expliquée : sinon le bouton resterait « en cours » sans réponse.
  try {
    await announceButtonBody(env, i, cid);
  } catch (error) {
    env.logger?.error('Erreur dans le bouton d’annonce du départ', { error });
    const why = explainDiscordError(error);
    await i.editReply(one(errorEmbed(why.message, why.title))).catch(() => undefined);
  }
}

async function announceButtonBody(
  env: CommandEnv,
  i: ButtonInteractionLike,
  cid: NonNullable<ReturnType<typeof parseWipeAnnounceCid>>,
): Promise<void> {
  if (i.guildId !== env.guildId)
    return i.followUpPrivate(one(errorEmbed('Cette action ne peut être utilisée que sur le serveur du clan.')));
  if (i.user.id !== cid.userId) return i.followUpPrivate(one(errorEmbed('Ce bouton est réservé à la personne qui a lancé la commande.')));
  if (cid.action === 'no')
    return i.editReply(
      one({
        color: COLOR.neutral,
        title: headline('warning', 'Publication annulée'),
        description: `${callout('warning', 'Rien n’a été publié.')}\n${nextStep('Relancez `/wipe annoncer` quand vous êtes prêt.')}`,
        footer: { text: FOOTER },
      }),
    );
  const auth = await authorizeCommand(env, 'wipe', i.user.id, { fresh: true, countRate: false });
  if (!auth.ok) return i.editReply(one(errorEmbed(auth.message)));
  if (!auth.actor.permissions.has('departures.plan')) return i.editReply(one(errorEmbed(ANNOUNCE_FAILURES.forbidden!)));
  const now = env.now();
  const dep = await getNextDeparture(env.prisma, now);
  if (dep?.eventId !== cid.eventId) return i.editReply(failure({ ok: false, code: 'not_found' }));
  const check = await checkDeparturePublish(env.discord, env.guildId, cid.channelId, dep.publication.messageId ? null : dep.mentionRoleId);
  if (!check.ok) return i.editReply(one(errorEmbed(check.message, 'Publication impossible')));
  const r = await announceDeparture(
    env.prisma,
    { discordId: auth.actor.discordId, username: auth.actor.username },
    cid.eventId,
    { channelId: cid.channelId, expectedVersion: dep.version },
    now,
    { perms: auth.actor.permissions },
  );
  if (!r.ok) return i.editReply(one(errorEmbed(ANNOUNCE_FAILURES[r.code] ?? 'Action impossible.')));
  // Envoi immédiat (la boucle du bot aurait fait de même dans les secondes qui suivent) ; le verrou en base empêche tout doublon.
  await processEventDiscordQueue({
    prisma: env.prisma,
    discord: env.discord,
    guildId: env.guildId,
    siteUrl: env.siteUrl,
    now: env.now,
    ...(env.logger ? { logger: env.logger } : {}),
  }).catch((error: unknown) => env.logger?.warn('Envoi immédiat de l’annonce impossible', { error }));
  const after = await getNextDeparture(env.prisma, env.now());
  const pub = after?.publication ?? r.publication;
  const link = after ? messageLink(env, after) : null;
  if (pub.state === 'PUBLISHED')
    return i.editReply(
      one({
        color: COLOR.success,
        title: headline('success', 'Départ publié sur Discord'),
        description: `${link ? `[Ouvrir le message publié](${link})` : 'Le message est publié.'}\nSalon : <#${pub.channelId ?? cid.channelId}>. Les réponses et les modifications y sont reportées automatiquement.`,
        footer: { text: `${NOTE} · ${FOOTER}` },
      }),
    );
  if (pub.state === 'ERROR')
    return i.editReply(
      one(
        errorEmbed(
          `${pub.lastErrorLabel ?? 'L’envoi a échoué.'} Corrigez le problème puis relancez \`/wipe annoncer\`.`,
          'Publication en erreur',
        ),
      ),
    );
  return i.editReply(
    one(
      warningEmbed(
        'Le message est en file d’envoi : le bot le publie dans un instant (`/wipe annoncer` affichera le lien).',
        'Publication en attente',
      ),
    ),
  );
}
