import {
  RANKING_SORTS,
  authorizeCommand,
  parseEventButton,
  optOutOfReminders,
  REMINDER_OPTOUT_ID,
  runEventButton,
  bankData,
  cancelTreasuryEntryRequest,
  categoryChoices,
  confirmTreasuryEntry,
  prepareTreasuryEntry,
  canOpenSite,
  cancelTransaction,
  confirmTransaction,
  financesData,
  helpData,
  historyData,
  isCommandName,
  leaderboardData,
  prepareTransaction,
  profileData,
  type CommandEnv,
  type CommandName,
  type DiscordPeriod,
  type RankingSort,
  type Refusal,
} from '@robrun/core';
import {
  CONFIRM_PREFIX,
  TREASURY_CONFIRM_PREFIX,
  COLOR,
  FOOTER,
  bankEmbed,
  treasuryConfirmationEmbed,
  treasuryRecordedEmbed,
  cancelledEmbed,
  confirmationEmbed,
  errorEmbed,
  financesEmbed,
  helpEmbed,
  helpViewFromValue,
  type HelpView,
  parseHelpCid,
  historyEmbed,
  invalidEmbed,
  leaderboardEmbed,
  profileEmbed,
  publishedEmbed,
  recordedEmbed,
  reply,
  siteEmbed,
  warningEmbed,
  type ActionRow,
  type Embed,
  type ReplyPayload,
} from './embeds';
import { newsEmbed, playersEmbed, serversEmbed } from './intel-embeds';
import { handleWipeAnnounceButton, parseWipeAnnounceCid, runWipeCommand } from './wipe-handler';
import { siteButton, withErrorIcons } from './design';
import { leaderboardTags, progressionProfileEmbed, runProgressionCommandInteraction } from './progression-handler';
import { runStrategyCommandInteraction } from './strategy-handler';
import { assistantAutocomplete, handleAssistantButton, runAssistantCommandInteraction } from './assistant-handler';
import { explainDiscordError } from './discord-errors';

/**
 * Traitement des interactions Discord. Aucune dépendance à discord.js : les interactions sont décrites par de petites interfaces
 * (voir `discordjs.ts` pour l'adaptateur réel), ce qui permet de tester toute la logique avec de fausses interactions.
 *
 * Règles communes :
 *  - TOUTE réponse est PRIVÉE (éphémère), erreurs comprises ; une réponse publique n'existe que si la commande est publiable,
 *    que l'administrateur l'a autorisée ET que l'utilisateur a choisi `publier` — et seulement APRÈS une autorisation réussie ;
 *  - les droits sont revérifiés à chaque utilisation (`authorizeCommand`) ;
 *  - aucune écriture sans confirmation (bouton) ; la confirmation revérifie tout.
 */
interface BaseInteractionLike {
  id: string;
  guildId: string | null;
  user: { id: string; bot: boolean };
}

export interface CommandInteractionLike extends BaseInteractionLike {
  commandName: string;
  /** Accusé de réception PRIVÉ (la réponse est toujours éphémère). */
  deferReply(): Promise<void>;
  editReply(payload: ReplyPayload): Promise<void>;
  /** Message PUBLIC dans le salon (utilisé uniquement pour une publication autorisée). */
  followUp(payload: ReplyPayload): Promise<void>;
  option: {
    user(name: string): { id: string; bot: boolean } | null;
    string(name: string): string | null;
    integer(name: string): number | null;
    boolean(name: string): boolean | null;
    /** Sous-commande invoquée (commandes à sous-commandes uniquement). */
    subcommand?(): string | null;
    /** Identifiant d'un rôle choisi dans une option « rôle ». */
    role?(name: string): string | null;
    /** Identifiant d'un salon choisi dans une option « salon ». */
    channel?(name: string): string | null;
  };
}

export interface ButtonInteractionLike extends BaseInteractionLike {
  customId: string;
  /** Valeurs choisies si l'interaction vient d'un menu déroulant. */
  values?: readonly string[];
  deferUpdate(): Promise<void>;
  /** Remplace le message qui porte le bouton. */
  editReply(payload: ReplyPayload): Promise<void>;
  /** Message privé séparé (n'altère pas le message d'origine). */
  followUpPrivate(payload: ReplyPayload): Promise<void>;
  /** Message PUBLIC dans le salon (partage volontaire d'une réponse, seulement si la commande est publiable et autorisée). */
  followUpPublic?(payload: ReplyPayload): Promise<void>;
}

export interface AutocompleteInteractionLike extends BaseInteractionLike {
  commandName: string;
  /** Texte en cours de saisie dans l'option ciblée (nom de l'option, valeur). */
  focused: { name: string; value: string };
  respond(choices: { name: string; value: string }[]): Promise<void>;
}

const PERIODS = ['today', 'week', 'month', 'all'] as const satisfies readonly DiscordPeriod[];
const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const oneOf = (value: string | null, allowed: readonly string[]): string | null =>
  value !== null && allowed.includes(value) ? value : null;
const pageOf = (value: number | null) => (value && Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 1);

const GENERIC_ERROR =
  'Une erreur est survenue. Aucune modification n’a été enregistrée si vous n’avez pas vu de confirmation. Réessayez dans un instant.';
const WRONG_GUILD = 'Cette commande ne peut être utilisée que sur le serveur du clan.';

const one = (e: Embed, components: ActionRow[] = []) => reply([e], components);

export async function handleCommandInteraction(env: CommandEnv, i: CommandInteractionLike): Promise<void> {
  try {
    await i.deferReply();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return;
  }
  const withIcons: CommandInteractionLike = Object.create(i, {
    editReply: { value: (payload: ReplyPayload) => i.editReply(withErrorIcons(payload, env.siteUrl)) },
  }) as CommandInteractionLike;
  try {
    await runCommand(env, withIcons);
  } catch (error) {
    env.logger?.error('Erreur dans une commande Discord', { error, command: i.commandName });
    const why = explainDiscordError(error);
    await i.editReply(one(errorEmbed(why.message, why.title))).catch(() => undefined);
  }
}

async function runCommand(env: CommandEnv, i: CommandInteractionLike): Promise<void> {
  if (i.guildId !== env.guildId) return i.editReply(one(errorEmbed(WRONG_GUILD)));
  const name = i.commandName;
  if (!isCommandName(name)) return i.editReply(one(errorEmbed('Commande inconnue. Elle a peut-être été retirée : utilisez `/aide`.')));

  const auth = await authorizeCommand(env, name, i.user.id);
  if (!auth.ok) return i.editReply(one(errorEmbed(auth.message)));
  const { actor, setting, spec } = auth;
  const wantsPublic = spec.shareable && setting.allowPublic && i.option.boolean('publier') === true;

  const send = async (payload: ReplyPayload) => {
    if (!wantsPublic) return i.editReply(payload);
    await i.followUp(payload);
    await i.editReply(one(publishedEmbed()));
  };

  switch (name satisfies CommandName) {
    case 'profil': {
      const target = i.option.user('joueur');
      if (target?.bot) return i.editReply(one(errorEmbed('Les bots n’ont pas de profil financier.', 'Joueur introuvable')));
      const subject = target?.id ?? i.user.id;
      const financial = profileEmbed(await profileData(env, actor, subject));
      // Fiche de progression : réponse privée seulement (jamais dans une publication), sans jamais retarder ni faire échouer le profil financier.
      const prog = wantsPublic ? null : await progressionProfileEmbed(env, actor, subject);
      if (!prog) return send(one(financial));
      const btn = siteButton(
        env.siteUrl,
        subject === i.user.id ? '/progression' : '/membres',
        subject === i.user.id ? 'Ouvrir PROGRESSION' : 'Annuaire des membres',
      );
      return send(reply([financial, prog], btn ? [{ type: 1, components: [btn] }] : []));
    }
    case 'classement': {
      const data = await leaderboardData(env, {
        sort: pick<RankingSort>(i.option.string('tri'), RANKING_SORTS, 'ratio'),
        period: pick(i.option.string('periode'), PERIODS, 'all'),
        page: pageOf(i.option.integer('page')),
      });
      return send(
        one(
          leaderboardEmbed(
            data,
            await leaderboardTags(
              env,
              actor,
              data.entries.map((e) => e.memberId),
            ),
            env.siteUrl,
          ),
        ),
      );
    }
    case 'finances':
      return send(
        one(financesEmbed(await financesData(env, actor, { period: pick(i.option.string('periode'), PERIODS, 'all') }), env.siteUrl)),
      );
    case 'historique': {
      const target = i.option.user('joueur');
      if (!target || target.bot) return i.editReply(one(errorEmbed('Indiquez un joueur du serveur.', 'Joueur introuvable')));
      const kind = pick(i.option.string('type'), ['all', 'CONTRIBUTION', 'EXPENSE'] as const, 'all');
      return i.editReply(
        one(historyEmbed(await historyData(env, { targetDiscordId: target.id, kind, page: pageOf(i.option.integer('page')) }), kind)),
      );
    }
    case 'site': {
      const s = siteEmbed(env.siteUrl, canOpenSite(actor));
      return send(one(s.embed, s.components));
    }
    case 'aide': {
      const h = await helpData(env, actor);
      const help = helpEmbed(h.entries, h.hiddenCount, env.siteUrl, { userId: i.user.id, view: 'home' });
      return i.editReply(one(help.embed, help.components));
    }
    case 'banque': {
      const periodKind = pick(i.option.string('periode'), PERIODS, 'all');
      return send(one(bankEmbed(await bankData(env, { period: periodKind }), periodKind, env.siteUrl)));
    }
    case 'recette':
    case 'decaissement': {
      const preview = await prepareTreasuryEntry(env, actor, {
        interactionId: i.id,
        kind: name === 'recette' ? 'INCOME' : 'EXPENSE',
        amountText: i.option.string('montant') ?? '',
        categoryText: i.option.string('categorie') ?? '',
        comment: i.option.string('commentaire'),
      });
      if (!preview.ok) return i.editReply(one(refusalEmbed(preview)));
      const c = treasuryConfirmationEmbed(preview);
      return i.editReply(one(c.embed, c.components));
    }
    case 'serveurs':
      return send(
        one(
          await serversEmbed(env, {
            region: oneOf(i.option.string('region'), ['eu', 'na']),
            type: oneOf(i.option.string('type'), ['first-timers', 'veterans']),
          }),
        ),
      );
    case 'wipe':
      return runWipeCommand(env, i, actor.permissions, send);
    case 'joueurs':
      return send(one(await playersEmbed(env)));
    case 'actualites': {
      const n = i.option.integer('nombre');
      return send(one(await newsEmbed(env, n && n >= 1 && n <= 5 ? n : 3)));
    }
    case 'equipement':
    case 'progression':
      return runStrategyCommandInteraction(env, i, name);
    case 'niveau':
    case 'succes':
    case 'defis':
    case 'titres':
    case 'objectifs':
      return runProgressionCommandInteraction(env, i, name, actor);
    case 'question':
    case 'guide':
    case 'item':
    case 'cle':
    case 'arme':
    case 'comparer':
    case 'braquage':
    case 'loot':
    case 'rentabilite':
    case 'vehicule':
    case 'base':
    case 'recherche':
    case 'carte':
    case 'astuce':
    case 'debutant':
    case 'police':
    case 'prison':
      return runAssistantCommandInteraction(env, i, name, { wantsPublic });
    case 'rapporte':
    case 'depense': {
      const target = i.option.user('joueur');
      if (!target || target.bot) return i.editReply(one(errorEmbed('Indiquez un joueur du serveur.', 'Joueur introuvable')));
      const preview = await prepareTransaction(env, actor, {
        interactionId: i.id,
        kind: name === 'rapporte' ? 'CONTRIBUTION' : 'EXPENSE',
        targetDiscordId: target.id,
        amountText: i.option.string('montant') ?? '',
        comment: i.option.string('commentaire'),
      });
      if (!preview.ok) return i.editReply(one(refusalEmbed(preview)));
      const c = confirmationEmbed(preview);
      return i.editReply(one(c.embed, c.components));
    }
  }
}

function refusalEmbed(r: Refusal): Embed {
  if (r.code === 'invalid') return invalidEmbed(r.issues);
  if (r.code === 'unverifiable') return warningEmbed(r.message, 'Vérification impossible');
  const title =
    r.code === 'self' || r.code === 'hierarchy'
      ? 'Hiérarchie'
      : r.code === 'not_initialized'
        ? 'Caisse non initialisée'
        : r.code === 'category_invalid'
          ? 'Catégorie invalide'
          : 'Action impossible';
  return errorEmbed(r.message, title);
}

/** Boutons « Confirmer » / « Annuler ». L'identifiant porte uniquement l'identifiant de la demande (le reste est en base). */
/** Boutons de catégorie de `/aide` : réservés à l'auteur, droits recalculés à chaque clic (ce qui n'est plus permis disparaît de la liste). */
async function handleHelpButton(
  env: CommandEnv,
  i: ButtonInteractionLike,
  nav0: { userId: string; view: HelpView | 'sel' },
): Promise<void> {
  const nav = { userId: nav0.userId, view: nav0.view === 'sel' ? helpViewFromValue(i.values?.[0]) : nav0.view };
  try {
    await i.deferUpdate();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return;
  }
  try {
    if (i.guildId !== env.guildId) return await i.followUpPrivate(one(errorEmbed(WRONG_GUILD)));
    if (nav.userId !== i.user.id)
      return await i.followUpPrivate(one(errorEmbed('Ces boutons appartiennent à une autre personne : lancez votre propre `/aide`.')));
    const auth = await authorizeCommand(env, 'aide', i.user.id);
    if (!auth.ok) return await i.followUpPrivate(one(errorEmbed(auth.message)));
    const h = await helpData(env, auth.actor);
    const help = helpEmbed(h.entries, h.hiddenCount, env.siteUrl, nav);
    await i.editReply(one(help.embed, help.components));
  } catch (error) {
    env.logger?.error('Échec du bouton d’aide', { error });
    const why = explainDiscordError(error);
    await i
      .followUpPrivate(one(errorEmbed(`${why.message} Relancez \`/aide\` si le menu ne répond plus.`, why.title)))
      .catch(() => undefined);
  }
}

export async function handleButtonInteraction(env: CommandEnv, i: ButtonInteractionLike): Promise<void> {
  if (i.customId === REMINDER_OPTOUT_ID) return handleReminderOptOut(env, i);
  const helpNav = parseHelpCid(i.customId);
  if (helpNav) return handleHelpButton(env, i, helpNav);
  if (await handleAssistantButton(env, i)) return;
  const wipeAnnounce = parseWipeAnnounceCid(i.customId);
  if (wipeAnnounce) return handleWipeAnnounceButton(env, i, wipeAnnounce);
  const eventButton = parseEventButton(i.customId);
  if (eventButton) return handleEventButton(env, i, eventButton);
  const [prefix, action, pendingId] = i.customId.split(':');
  const treasury = prefix === TREASURY_CONFIRM_PREFIX;
  if ((prefix !== CONFIRM_PREFIX && !treasury) || (action !== 'ok' && action !== 'no') || !pendingId || !/^\d{17,20}$/.test(pendingId))
    return;
  try {
    await i.deferUpdate();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return;
  }
  try {
    if (i.guildId !== env.guildId) return await i.editReply(one(errorEmbed(WRONG_GUILD)));
    if (treasury) {
      if (action === 'no') {
        const res = await cancelTreasuryEntryRequest(env, { pendingId, actorDiscordId: i.user.id });
        if (!res.ok) return await answerRefusal(i, res);
        return await i.editReply(
          one(
            res.alreadyRecorded
              ? warningEmbed(
                  'Cette demande a déjà été enregistrée : elle ne peut plus être annulée ici (corrigez ou annulez-la depuis la page Banque du site).',
                  'Déjà enregistré',
                )
              : cancelledEmbed(),
          ),
        );
      }
      const res = await confirmTreasuryEntry(env, { pendingId, actorDiscordId: i.user.id });
      if (!res.ok) return await answerRefusal(i, res);
      return await i.editReply(one(treasuryRecordedEmbed(res)));
    }
    if (action === 'no') {
      const res = await cancelTransaction(env, { pendingId, actorDiscordId: i.user.id });
      if (!res.ok) return await answerRefusal(i, res);
      return await i.editReply(
        one(
          res.alreadyRecorded
            ? warningEmbed(
                'Cette demande a déjà été enregistrée : elle ne peut plus être annulée ici (corrigez ou annulez-la depuis le site).',
                'Déjà enregistré',
              )
            : cancelledEmbed(),
        ),
      );
    }
    const res = await confirmTransaction(env, { pendingId, actorDiscordId: i.user.id });
    if (!res.ok) return await answerRefusal(i, res);
    return await i.editReply(one(recordedEmbed(res)));
  } catch (error) {
    env.logger?.error('Erreur dans une confirmation Discord', { error });
    await i.editReply(one(errorEmbed(GENERIC_ERROR, 'Erreur'))).catch(() => undefined);
  }
}

/** Boutons des opérations du clan : réponse TOUJOURS privée (le message public n'est jamais modifié par un clic). */
async function handleEventButton(
  env: CommandEnv,
  i: ButtonInteractionLike,
  b: NonNullable<ReturnType<typeof parseEventButton>>,
): Promise<void> {
  try {
    await i.deferUpdate();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return;
  }
  try {
    if (i.guildId !== env.guildId) return await i.followUpPrivate(one(errorEmbed(WRONG_GUILD)));
    const r = await runEventButton(env, { eventId: b.eventId, action: b.action, discordId: i.user.id });
    const embed: Embed = r.ok
      ? {
          color: COLOR.success,
          title: r.title,
          description: r.text,
          footer: { text: FOOTER },
          ...(r.thumbnailUrl ? { thumbnail: { url: r.thumbnailUrl } } : {}),
        }
      : errorEmbed(r.text, r.title);
    await i.followUpPrivate(one(embed));
  } catch (error) {
    env.logger?.error('Erreur dans un bouton d’opération', { error });
    const why = explainDiscordError(error);
    await i.followUpPrivate(one(errorEmbed(why.message, why.title))).catch(() => undefined);
  }
}

async function answerRefusal(i: ButtonInteractionLike, r: Refusal): Promise<void> {
  // Un autre utilisateur ne doit jamais pouvoir altérer le message de l'auteur : réponse privée séparée.
  if (r.code === 'not_yours') return i.followUpPrivate(one(errorEmbed(r.message)));
  return i.editReply(one(refusalEmbed(r)));
}

/**
 * Saisie assistée de la catégorie (`/recette`, `/decaissement`). Répond TOUJOURS (liste vide au moindre doute) et ne révèle rien :
 * seuls les noms des catégories actives sont proposés, à un utilisateur autorisé à utiliser la commande.
 */
export async function handleAutocompleteInteraction(env: CommandEnv, i: AutocompleteInteractionLike): Promise<void> {
  let choices: { name: string; value: string }[] = [];
  try {
    if (i.guildId === env.guildId && !i.user.bot) {
      if (i.focused.name === 'categorie') {
        choices = await categoryChoices(env, { command: i.commandName, discordId: i.user.id, query: i.focused.value });
      } else {
        choices = (await assistantAutocomplete(env, i)) ?? [];
      }
    }
  } catch (error) {
    env.logger?.warn('Saisie assistée impossible', { error });
  }
  await i.respond(choices).catch(() => undefined);
}

/** Bouton « Ne plus recevoir de rappels » d'un message privé : valable en message privé (aucun droit requis, ne concerne que l'auteur du clic). */
async function handleReminderOptOut(env: CommandEnv, i: ButtonInteractionLike): Promise<void> {
  try {
    await i.deferUpdate();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return;
  }
  try {
    if (!(await optOutOfReminders(env.prisma, i.user.id))) {
      await i.editReply(one(errorEmbed('Ton compte n’est pas encore connu du clan : aucun rappel ne t’est destiné pour le moment.')));
      return;
    }
    await i.editReply(
      reply([
        {
          color: COLOR.neutral,
          title: 'C’est noté',
          description: 'Tu ne recevras plus de rappels de connexion. Tu peux te connecter à tout moment depuis le site.',
          footer: { text: FOOTER },
        },
      ]),
    );
  } catch (error) {
    env.logger?.error('Refus de rappel non enregistré', { error });
    await i.editReply(one(errorEmbed('Ton choix n’a pas pu être enregistré. Réessaie dans un instant.')));
  }
}
