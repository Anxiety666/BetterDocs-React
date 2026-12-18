import { explainDiscordError } from './discord-errors';
import {
  discordItems,
  firstThumb,
  itemLink,
  assistantChoices,
  applyMemory,
  authorizeCommand,
  deepenAnswer,
  isAssistantCommand,
  loadSharedMemory,
  runAssistantCommand,
  type CommandEnv,
  type AssistantContext,
  type CommandName,
} from '@robrun/core';
import { AssistantSessions } from './assistant-session';
import { answerEmbed, answerPages, answerReply, deepEmbed, parseCid } from './assistant-embeds';
import { errorEmbed, publishedEmbed, reply, warningEmbed, type Embed, type ReplyPayload } from './embeds';
import type { AutocompleteInteractionLike, ButtonInteractionLike, CommandInteractionLike } from './handler';

/** Mémoire temporaire partagée par les commandes de l'assistant (jamais écrite en base). Remplaçable dans les tests. */
export const assistantSessions = { current: new AssistantSessions() };

/**
 * Continuité site ↔ Discord (phase 13.2.1) : les préférences de jeu du membre ne sont lues QUE si lui-même a activé la copie
 * (table `AssistantDiscordMemory`, absente sinon). Le contexte de la conversation en cours prime. Aucun modèle de langage au bot.
 */
/**
 * Séparation technique : le bot ne lit la copie que si SON rôle PostgreSQL est restreint — aucun droit sur la table source des préférences,
 * ni d'écriture sur la copie (rôle `robrun_bot` via BOT_DATABASE_URL). Rôle trop large (ex. rôle applicatif ou propriétaire) = on n'utilise PAS la
 * mémoire partagée (échec fermé) : la séparation ne repose jamais sur une simple convention de code.
 */
const roleCheck = new WeakMap<object, Promise<boolean>>();
function botRoleIsRestricted(env: CommandEnv): Promise<boolean> {
  let p = roleCheck.get(env.prisma);
  if (!p) {
    p = env.prisma.$queryRaw<
      { wide: boolean }[]
    >`SELECT (has_table_privilege(current_user, '"AssistantPreference"', 'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege(current_user, '"AssistantDiscordMemory"', 'INSERT,UPDATE,DELETE')) AS wide`
      .then((r) => r[0]?.wide === false)
      .catch(() => false);
    roleCheck.set(env.prisma, p);
  }
  return p;
}

async function withSharedMemory(env: CommandEnv, discordId: string, base: AssistantContext, enabled = true): Promise<AssistantContext> {
  if (!enabled) return base; // réponse publiée : jamais enrichie par la mémoire personnelle
  try {
    if (!(await botRoleIsRestricted(env))) return base;
    const u = await env.prisma.user.findUnique({ where: { discordId }, select: { id: true } });
    if (!u) return base;
    return applyMemory(base, await loadSharedMemory(env.prisma, u.id));
  } catch {
    return base; // jamais bloquant : sans mémoire, l'assistant répond comme avant
  }
}

const one = (e: Embed) => reply([e]);

/**
 * Éléments visuels de la réponse : vignette = image VALIDÉE du catalogue central du premier objet illustré, liens = fiches PUBLIÉES des trois premières
 * sources (comparateur d'armes : une fiche par arme). Sinon rien. Une panne n'empêche jamais la réponse.
 */
async function visualsOf(
  env: Pick<CommandEnv, 'prisma' | 'siteUrl'>,
  answer: { status: string; sources: { slug: string }[] },
): Promise<{ thumbnail: string | null; links: string | null }> {
  if (answer.status !== 'ANSWER') return { thumbnail: null, links: null };
  try {
    const items = await discordItems(
      env.prisma,
      answer.sources.slice(0, 3).map((s) => s.slug),
      env.siteUrl,
    );
    const links = items.filter((x) => x.url).map((x) => itemLink(x.name, x.url));
    return { thumbnail: firstThumb(items), links: links.length ? links.join(' · ') : null };
  } catch {
    return { thumbnail: null, links: null };
  }
}
const visualsArgs = async (
  env: Pick<CommandEnv, 'prisma' | 'siteUrl'>,
  answer: { status: string; sources: { slug: string }[] },
): Promise<[string | null, string | null]> => {
  const v = await visualsOf(env, answer);
  return [v.thumbnail, v.links];
};
const EXPIRED = 'Cette réponse n’est plus disponible (elle expire après 15 minutes ou au redémarrage du bot). Relancez la commande.';

/** Exécute l'une des 17 commandes. Réponse privée par défaut ; `send` gère la publication autorisée (sans boutons de session). */
export async function runAssistantCommandInteraction(
  env: CommandEnv,
  i: CommandInteractionLike,
  name: CommandName,
  opts: { wantsPublic: boolean },
): Promise<void> {
  const s = assistantSessions.current;
  const res = await runAssistantCommand(
    { prisma: env.prisma, now: env.now },
    name,
    {
      texte: i.option.string('texte'),
      nom: i.option.string('nom'),
      sujet: i.option.string('sujet'),
      a: i.option.string('a'),
      b: i.option.string('b'),
      lieu: i.option.string('lieu'),
      budget: i.option.string('budget'),
      joueurs: i.option.integer('joueurs'),
      portee: i.option.string('portee'),
      niveau: i.option.string('niveau'),
    },
    await withSharedMemory(env, i.user.id, s.context(i.user.id), !opts.wantsPublic),
    { userKey: i.user.id },
  );
  if (!res.ok) return i.editReply(one(errorEmbed(res.message, 'Précision nécessaire')));
  s.setContext(i.user.id, res.answer.context);
  const pages = answerPages(res.answer);
  if (opts.wantsPublic) {
    // Publication choisie et autorisée : le contenu (connaissances du jeu) est public, sans bouton lié à une session privée.
    await i.followUp(reply([answerEmbed(res.answer, pages, 0, ...(await visualsArgs(env, res.answer)))]));
    return i.editReply(one(publishedEmbed()));
  }
  const sid = s.put({ userId: i.user.id, command: name, question: res.question, answer: res.answer });
  return i.editReply(
    answerReply({
      sid,
      page: 0,
      pages,
      answer: res.answer,
      siteUrl: env.siteUrl,
      canShare: await canShare(env, name, i.user.id),
      command: name,
    }),
  );
}

async function canShare(env: CommandEnv, name: string, userId: string): Promise<boolean> {
  const a = await authorizeCommand(env, name as CommandName, userId, { countRate: false });
  return a.ok && a.spec.shareable && a.setting.allowPublic;
}

/** Boutons de la réponse : pages, approfondir, partager, questions suivantes. Réservés à l'utilisateur qui a posé la question. */
export async function handleAssistantButton(env: CommandEnv, i: ButtonInteractionLike): Promise<boolean> {
  const b = parseCid(i.customId);
  if (!b) return false;
  try {
    await i.deferUpdate();
  } catch (error) {
    env.logger?.warn('Interaction expirée avant l’accusé de réception', { error });
    return true;
  }
  try {
    if (i.guildId !== env.guildId) {
      await i.followUpPrivate(one(errorEmbed('Cette action ne peut être utilisée que sur le serveur du clan.')));
      return true;
    }
    const s = assistantSessions.current;
    const sess = s.get(b.sid);
    if (!sess) {
      await i.followUpPrivate(one(warningEmbed(EXPIRED, 'Réponse expirée')));
      return true;
    }
    if (sess.userId !== i.user.id) {
      await i.followUpPrivate(one(errorEmbed('Ces boutons appartiennent à une autre personne : lancez votre propre commande.')));
      return true;
    }
    // Droits revérifiés à chaque clic (rôle retiré entre-temps = refus).
    const auth = await authorizeCommand(env, sess.command as CommandName, i.user.id);
    if (!auth.ok) {
      await i.followUpPrivate(one(errorEmbed(auth.message)));
      return true;
    }
    const pages = answerPages(sess.answer);
    const shareOk = auth.spec.shareable && auth.setting.allowPublic;
    const base = { sid: b.sid, answer: sess.answer, siteUrl: env.siteUrl, canShare: shareOk, pages, command: sess.command };
    if (b.action === 'prev' || b.action === 'next') {
      const page = Math.min(Math.max(sess.page + (b.action === 'next' ? 1 : -1), 0), pages.length - 1);
      s.touch(b.sid, page);
      await i.editReply(answerReply({ ...base, page }));
    } else if (b.action === 'deep') {
      await i.followUpPrivate(one(deepEmbed(sess.answer, await deepenAnswer(env.prisma, sess.answer))));
    } else if (b.action === 'share') {
      if (!shareOk) {
        await i.followUpPrivate(
          one(errorEmbed('La publication de cette commande dans le salon n’est pas autorisée par les administrateurs.')),
        );
      } else if (sess.shared) {
        await i.followUpPrivate(one(warningEmbed('Cette réponse a déjà été publiée dans le salon.', 'Déjà publiée')));
      } else if (!i.followUpPublic) {
        await i.followUpPrivate(one(errorEmbed('La publication dans le salon n’est pas possible depuis ce message.')));
      } else {
        sess.shared = true;
        try {
          await i.followUpPublic(reply([answerEmbed(sess.answer, pages, 0, ...(await visualsArgs(env, sess.answer)))]));
        } catch (e) {
          sess.shared = false;
          throw e;
        }
        await i.followUpPrivate(one(publishedEmbed()));
      }
    } else {
      const idx = Number(b.action.slice(1));
      const list = b.action.startsWith('c') ? (sess.answer.clarify?.choices ?? []) : sess.answer.followUps;
      const question = list[idx];
      if (!question) {
        await i.followUpPrivate(one(warningEmbed(EXPIRED, 'Réponse expirée')));
        return true;
      }
      const res = await runAssistantCommand(
        { prisma: env.prisma, now: env.now },
        'question',
        { texte: question },
        await withSharedMemory(env, i.user.id, s.context(i.user.id)),
        {
          userKey: i.user.id,
        },
      );
      if (!res.ok) {
        await i.followUpPrivate(one(errorEmbed(res.message)));
        return true;
      }
      s.setContext(i.user.id, res.answer.context);
      const sid = s.put({ userId: i.user.id, command: 'question', question, answer: res.answer });
      const fresh = answerPages(res.answer);
      // Réponse suivante : nouveau message privé (la précédente reste consultable).
      const payload: ReplyPayload = answerReply({
        sid,
        page: 0,
        pages: fresh,
        answer: res.answer,
        siteUrl: env.siteUrl,
        canShare: await canShare(env, 'question', i.user.id),
      });
      await i.followUpPrivate(payload);
    }
  } catch (error) {
    env.logger?.error('Erreur dans un bouton de l’assistant', { error });
    const why = explainDiscordError(error);
    await i.followUpPrivate(one(errorEmbed(why.message, why.title))).catch(() => undefined);
  }
  return true;
}

/** Saisie assistée des commandes de l'assistant : seulement les noms de fiches PUBLIÉES, pour un utilisateur autorisé. */
export async function assistantAutocomplete(
  env: CommandEnv,
  i: AutocompleteInteractionLike,
): Promise<{ name: string; value: string }[] | null> {
  if (!isAssistantCommand(i.commandName)) return null;
  if (!['nom', 'sujet', 'a', 'b', 'lieu'].includes(i.focused.name)) return [];
  const auth = await authorizeCommand(env, i.commandName as CommandName, i.user.id, { countRate: false });
  if (!auth.ok) return [];
  return assistantChoices(env.prisma, i.commandName, i.focused.value);
}
