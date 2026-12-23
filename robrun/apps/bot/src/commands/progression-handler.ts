import {
  identity,
  bannerImage,
  levelCrestId,
  levelEmblemId,
  levelProgress,
  progression,
  type CommandActor,
  type CommandEnv,
  type CommandName,
} from '@robrun/core';
import { COLOR, errorEmbed, plain, reply, type ActionRow, type Embed } from './embeds';
import { callout, headline, iconThumb, inlineStats, meter, nextStep, siteButton } from './design';
import type { CommandInteractionLike } from './handler';

/**
 * Commandes de PROGRESSION (phase 13.3) : lecture seule de l'état DÉJÀ synchronisé par le site (le bot n'a aucun droit d'écriture sur ces tables),
 * réponses privées, jamais publiables. Aucune donnée financière n'est montrée sans le droit `contributions.view`, aucun rôle Discord n'est
 * jamais modifié par un niveau ou un titre.
 */
const RARITY: Record<string, string> = { COMMON: 'Commun', UNCOMMON: 'Peu commun', RARE: 'Rare', EPIC: 'Épique', LEGENDARY: 'Légendaire' };
const NOT_ENABLED = 'La progression n’est pas activée sur ce serveur : rien n’est compté pour le moment.';

function siteRow(siteUrl: string | null, view: string, label: string, also: [string, string][] = []): ActionRow[] {
  const buttons = [[view, label] as [string, string], ...also]
    .map(([v, l]) => siteButton(siteUrl, v.startsWith('/') ? v : `/progression${v ? `?vue=${v}` : ''}`, l))
    .filter((b): b is NonNullable<typeof b> => b !== null)
    .slice(0, 5);
  return buttons.length ? [{ type: 1, components: buttons }] : [];
}
/** Liens directs vers la collection et l'atelier d'identité (page du site, `profil.view`). */
export const COLLECTION_LINK: [string, string] = ['/profil/atelier?vue=collection', 'Ma collection'];
export const ATELIER_LINK: [string, string] = ['/profil/atelier', 'Atelier'];
export const PROGRESSION_FOOTER = 'PROGRESSION · mise à jour par le site';
const thumbOf = (siteUrl: string | null | undefined, id: string): { thumbnail: { url: string } } | null => {
  const t = iconThumb(siteUrl, id);
  return t ? { thumbnail: t } : null;
};
const num = (n: number): string => n.toLocaleString('fr-FR');
const lim = (s: string, max = 1000): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/**
 * Couleur d'accent choisie par le membre dans l'atelier (lecture seule, revalidée côté cœur : un élément verrouillé retombe sur le défaut).
 * C'est uniquement la couleur de l'embed : le bot ne modifie jamais l'avatar, le cadre ni la bannière du vrai compte Discord.
 */
async function accentColor(env: CommandEnv, viewer: { userId: string; canFinance: boolean; readOnly: true }): Promise<number> {
  try {
    const a = (await identity.appearancesFor(env.prisma, viewer, [viewer.userId])).get(viewer.userId);
    const m = /^#([0-9a-f]{6})$/i.exec(a?.accent.tint ?? '');
    return m?.[1] ? parseInt(m[1], 16) : COLOR.brand;
  } catch {
    return COLOR.brand;
  }
}

/**
 * Niveau et titre publics des joueurs d'une page de classement financier : mêmes règles que la fiche de joueur (membre « Clan », présent sur
 * le serveur, jamais d'expérience financière sans `contributions.view`). Échec = pas d'étiquette, jamais d'échec de la commande.
 */
export async function leaderboardTags(
  env: CommandEnv,
  actor: CommandActor,
  userIds: string[],
): Promise<Map<string, { level: number; title: string | null }>> {
  const out = new Map<string, { level: number; title: string | null }>();
  try {
    const cards = await identity.cardsFor(
      env.prisma,
      { userId: actor.user.id, canFinance: actor.permissions.has('contributions.view'), readOnly: true },
      userIds.slice(0, 100),
    );
    for (const [id, c] of Object.entries(cards)) out.set(id, { level: c.level, title: c.title });
  } catch {
    /* pas d'étiquette */
  }
  return out;
}

export async function runProgressionCommandInteraction(
  env: CommandEnv,
  i: CommandInteractionLike,
  name: CommandName,
  actor: CommandActor,
): Promise<void> {
  const viewer = { userId: actor.user.id, canFinance: actor.permissions.has('contributions.view'), readOnly: true } as const;
  // Pas de mention financière dans le pied d'un message de progression (le pied commun parle d'argent virtuel : hors sujet ici).
  const footer = { text: PROGRESSION_FOOTER };

  if (name === 'niveau') {
    const o = await progression.getOverview(env.prisma, viewer);
    if (!o.enabled) return i.editReply(reply([errorEmbed(NOT_ENABLED, 'Progression')]));
    const lp = o.level;
    const lines = [
      `**Niveau ${lp.level}** · ${plain(o.band.name)}${o.equippedTitle ? ` · ${plain(o.equippedTitle.label)}` : ''}`,
      lp.needed === 0
        ? 'Niveau maximal atteint.'
        : `${meter(lp.into, lp.needed)} ${num(lp.into)} / ${num(lp.needed)} pour le niveau ${lp.level + 1}`,
      inlineStats([
        ['Expérience', num(o.xpTotal)],
        ['Cette semaine', `+${num(o.xpThisWeek)}`],
        ['Trophées', `${o.trophyCount.unlocked}/${o.trophyCount.total}`],
      ]),
    ];
    const near = o.near
      .slice(0, 3)
      .map((n) => `• **${plain(n.label)}** — ${num(n.value)}/${num(n.target)}${n.percent > 0 ? ` (${n.percent} %)` : ''}`);
    const embed: Embed = {
      color: await accentColor(env, viewer),
      title: headline('ranking', 'Votre progression'),
      description: [
        lines.join('\n'),
        near.length ? `**Prochaines récompenses**\n${near.join('\n')}` : '',
        !near.length && o.discover.length
          ? `**Pour démarrer**\n${o.discover.map((d) => `• **${plain(d.label)}** — ${plain(d.hint)}`).join('\n')}`
          : '',
        nextStep('`/succes`, `/defis` ou `/objectifs` pour le détail.'),
      ]
        .filter(Boolean)
        .join('\n\n'),
      footer,
      ...(thumbOf(env.siteUrl, levelCrestId(o.level.level)) ?? {}),
    };
    return i.editReply(
      reply(
        [embed],
        siteRow(env.siteUrl, '', 'Ouvrir PROGRESSION', [
          ['accomplissements', 'Trophées'],
          ['defis', 'Défis'],
          COLLECTION_LINK,
          ATELIER_LINK,
        ]),
      ),
    );
  }

  if (name === 'succes') {
    const [t, o] = await Promise.all([progression.getTrophies(env.prisma, viewer), progression.getOverview(env.prisma, viewer)]);
    if (!o.enabled) return i.editReply(reply([errorEmbed(NOT_ENABLED, 'Progression')]));
    const fields = t.categories
      .map((c) => {
        const got = c.items.filter((x) => !x.locked);
        return {
          name: `${plain(c.name)} · ${got.length}/${c.items.length}`,
          value: lim(
            got.length
              ? got
                  .slice(0, 8)
                  .map(
                    (x) =>
                      `• ${plain(x.name)}${x.bestRarity ? ` _(${RARITY[x.bestRarity] ?? ''})_` : ''}${x.tiers.length > 1 ? ` ${x.currentTier}/${x.tiers.length}` : ''}`,
                  )
                  .join('\n')
              : '_Rien encore_',
          ),
          inline: true,
        };
      })
      .slice(0, 12);
    const near = o.near.filter((n) => n.kind === 'trophy').slice(0, 3);
    const embed: Embed = {
      color: await accentColor(env, viewer),
      ...(thumbOf(env.siteUrl, levelEmblemId(o.band.index)) ?? {}),
      title: headline('ranking', `Accomplissements · ${t.unlocked}/${t.total}`),
      description: near.length
        ? `**Presque débloqués**\n${near.map((n) => `• **${plain(n.label)}** — ${num(n.value)}/${num(n.target)}`).join('\n')}`
        : callout('tip', 'Les accomplissements secrets se révèlent quand vous les débloquez.'),
      fields,
      footer,
    };
    return i.editReply(
      reply(
        [embed],
        siteRow(env.siteUrl, 'accomplissements', 'Galerie des trophées', [['titres', 'Titres'], COLLECTION_LINK, ['', 'Vue d’ensemble']]),
      ),
    );
  }

  if (name === 'defis') {
    const o = await progression.getOverview(env.prisma, viewer);
    if (!o.enabled) return i.editReply(reply([errorEmbed(NOT_ENABLED, 'Progression')]));
    const list = o.challenges.filter((c) => c.state !== 'EXPIRED');
    const embed: Embed = {
      color: await accentColor(env, viewer),
      ...(thumbOf(env.siteUrl, levelEmblemId(o.band.index)) ?? {}),
      title: headline('operation', 'Défis'),
      description: list.length
        ? list
            .slice(0, 12)
            .map(
              (c) =>
                `**${plain(c.title)}** · ${plain(c.periodLabel)}\n${c.state === 'DONE' ? '✅ Accompli' : `${meter(c.value, c.target)} ${c.value}/${c.target}`}${c.rewardXp > 0 ? ` · +${c.rewardXp} pts` : ''}`,
            )
            .join('\n\n')
        : 'Aucun défi actif. Rien à rattraper.',
      footer,
    };
    return i.editReply(reply([embed], siteRow(env.siteUrl, 'defis', 'Ouvrir les défis')));
  }

  if (name === 'titres') {
    const [titles, o] = await Promise.all([progression.getTitles(env.prisma, viewer), progression.getOverview(env.prisma, viewer)]);
    const mine = titles.filter((t) => t.unlocked);
    const equipped = titles.find((t) => t.equipped);
    const embed: Embed = {
      color: await accentColor(env, viewer),
      ...(thumbOf(env.siteUrl, levelEmblemId(o.band.index)) ?? {}),
      title: headline('ranking', 'Titres honorifiques'),
      description: titles.length
        ? [
            equipped
              ? `**Titre équipé** : ${plain(equipped.label)}${RARITY[equipped.rarity] ? ` _(${RARITY[equipped.rarity]})_` : ''}`
              : '',
            mine.length
              ? `**Débloqués**\n${mine.map((t) => `${t.equipped ? '▶ ' : '• '}${plain(t.label)}`).join('\n')}`
              : '_Aucun titre débloqué._',
            `**À débloquer**\n${lim(
              titles
                .filter((t) => !t.unlocked)
                .slice(0, 8)
                .map((t) => `• ${plain(t.label)} — ${plain(t.hint)}`)
                .join('\n') || '_Tout est débloqué._',
            )}`,
            callout(
              'tip',
              'Un titre est honorifique : il ne change ni grade, ni permissions, ni rôles Discord. L’équipement se fait sur le site.',
            ),
          ]
            .filter(Boolean)
            .join('\n\n')
        : NOT_ENABLED,
      footer,
    };
    return i.editReply(reply([embed], siteRow(env.siteUrl, 'titres', 'Équiper un titre', [ATELIER_LINK, COLLECTION_LINK])));
  }

  // objectifs
  const c = await progression.getClanOverview(env.prisma, { canFinance: viewer.canFinance, readOnly: true });
  const embed: Embed = {
    color: await accentColor(env, viewer),
    title: headline('operation', 'Objectifs du clan'),
    description: c.goals.length
      ? c.goals
          .filter((g) => g.state !== 'EXPIRED')
          .slice(0, 6)
          .map(
            (g) =>
              `**${plain(g.title)}**\n${g.state === 'COMPLETED' ? '✅ Atteint ensemble' : `${meter(g.value, g.target)} ${num(Math.min(g.value, g.target))}/${num(g.target)}`}`,
          )
          .join('\n\n') || 'Aucun objectif en cours.'
      : 'Aucun objectif collectif pour le moment.',
    fields: c.milestones.slice(0, 6).map((m) => ({
      name: plain(m.name),
      value: `${m.reached ? '✅' : meter(m.value, m.at)} · ${RARITY[m.rarity] ?? ''}`,
      inline: true,
    })),
    footer,
  };
  return i.editReply(reply([embed], siteRow(env.siteUrl, 'objectifs', 'Voir les objectifs')));
}

/**
 * Fiche de PROGRESSION ajoutée à `/profil` (réponse privée seulement : jamais dans une publication). Pour un autre joueur : uniquement si ce membre a
 * choisi la visibilité « Clan » ET si l'acteur a le droit de voir les membres ; sinon `null` (aucune différence visible avec « pas de progression »).
 */
export async function progressionProfileEmbed(env: CommandEnv, actor: CommandActor, targetDiscordId: string): Promise<Embed | null> {
  const target = await env.prisma.user.findUnique({
    where: { discordId: targetDiscordId },
    select: { id: true, discordId: true, username: true, globalName: true },
  });
  if (!target) return null;
  const self = target.id === actor.user.id;
  if (!self && !actor.permissions.has('members.view')) return null;
  const viewer = { userId: actor.user.id, canFinance: actor.permissions.has('contributions.view'), readOnly: true } as const;
  const card = await progression.getPlayerCard(env.prisma, viewer, target.id);
  if (!card) return null;
  const name = plain(target.globalName ?? target.username);
  const lp = levelProgress(card.xp);
  const lines = [
    `**Niveau ${card.level}** · ${plain(card.band)}${card.title ? ` · _${plain(card.title)}_` : ''}`,
    lp.needed === 0
      ? 'Niveau maximal atteint.'
      : `${meter(lp.into, lp.needed)} ${num(lp.into)} / ${num(lp.needed)} pour le niveau ${card.level + 1}`,
  ];
  const fields: NonNullable<Embed['fields']> = [];
  if (card.showcase.length)
    fields.push({
      name: 'Trophées favoris',
      value: lim(card.showcase.map((t) => `• ${plain(t.name)}${t.bestRarity ? ` _(${RARITY[t.bestRarity] ?? ''})_` : ''}`).join('\n')),
      inline: true,
    });
  if (card.specialties.length)
    fields.push({
      name: 'Spécialités',
      value: lim(card.specialties.map((s) => `• **${plain(s.label)}** — ${plain(s.detail)}`).join('\n')),
      inline: true,
    });
  if (card.recent.length)
    fields.push({
      name: 'Derniers trophées',
      value: lim(card.recent.map((r) => `• ${plain(r.name)} _(${RARITY[r.rarity] ?? ''})_`).join('\n')),
      inline: false,
    });
  return {
    color: COLOR.brand,
    title: headline('ranking', `Progression — ${name}`),
    description: lines.join('\n'),
    fields,
    ...(thumbOf(env.siteUrl, levelCrestId(card.level)) ?? {}),
    ...(bannerImage(env.siteUrl, 'carte-profil') ? { image: bannerImage(env.siteUrl, 'carte-profil')! } : {}),
    footer: { text: PROGRESSION_FOOTER },
  };
}
