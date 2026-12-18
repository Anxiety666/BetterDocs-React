import { progression, type CommandActor, type CommandEnv, type CommandName } from '@robrun/core';
import { COLOR, FOOTER, errorEmbed, plain, reply, type ActionRow, type Embed } from './embeds';
import { callout, headline, inlineStats, meter, nextStep, siteButton } from './design';
import type { CommandInteractionLike } from './handler';

/**
 * Commandes de PROGRESSION (phase 13.3) : lecture seule de l'état DÉJÀ synchronisé par le site (le bot n'a aucun droit d'écriture sur ces tables),
 * réponses privées, jamais publiables. Aucune donnée financière n'est montrée sans le droit `contributions.view`, aucun rôle Discord n'est
 * jamais modifié par un niveau ou un titre.
 */
const RARITY: Record<string, string> = { COMMON: 'Commun', UNCOMMON: 'Peu commun', RARE: 'Rare', EPIC: 'Épique', LEGENDARY: 'Légendaire' };
const NOT_ENABLED = 'La progression n’est pas activée sur ce serveur : rien n’est compté pour le moment.';

function siteRow(siteUrl: string | null, view: string, label: string): ActionRow[] {
  const b = siteButton(siteUrl, `/progression${view ? `?vue=${view}` : ''}`, label);
  return b ? [{ type: 1, components: [b] }] : [];
}
const num = (n: number): string => n.toLocaleString('fr-FR');
const lim = (s: string, max = 1000): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export async function runProgressionCommandInteraction(
  env: CommandEnv,
  i: CommandInteractionLike,
  name: CommandName,
  actor: CommandActor,
): Promise<void> {
  const viewer = { userId: actor.user.id, canFinance: actor.permissions.has('contributions.view'), readOnly: true } as const;
  const footer = { text: `PROGRESSION · mise à jour par le site · ${FOOTER}` };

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
    const near = o.near.slice(0, 3).map((n) => `• **${plain(n.label)}** — ${num(n.value)}/${num(n.target)} (${n.percent} %)`);
    const embed: Embed = {
      color: COLOR.brand,
      title: headline('ranking', 'Votre progression'),
      description: [
        lines.join('\n'),
        near.length ? `**Bientôt à portée**\n${near.join('\n')}` : '',
        nextStep('`/succes`, `/defis` ou `/objectifs` pour le détail.'),
      ]
        .filter(Boolean)
        .join('\n\n'),
      footer,
    };
    return i.editReply(reply([embed], siteRow(env.siteUrl, '', 'Ouvrir PROGRESSION')));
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
      color: COLOR.brand,
      title: headline('ranking', `Accomplissements · ${t.unlocked}/${t.total}`),
      description: near.length
        ? `**Presque débloqués**\n${near.map((n) => `• **${plain(n.label)}** — ${num(n.value)}/${num(n.target)}`).join('\n')}`
        : callout('tip', 'Les accomplissements secrets se révèlent quand vous les débloquez.'),
      fields,
      footer,
    };
    return i.editReply(reply([embed], siteRow(env.siteUrl, 'accomplissements', 'Voir tous les accomplissements')));
  }

  if (name === 'defis') {
    const o = await progression.getOverview(env.prisma, viewer);
    if (!o.enabled) return i.editReply(reply([errorEmbed(NOT_ENABLED, 'Progression')]));
    const list = o.challenges.filter((c) => c.state !== 'EXPIRED');
    const embed: Embed = {
      color: COLOR.brand,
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
    const titles = await progression.getTitles(env.prisma, viewer);
    const mine = titles.filter((t) => t.unlocked);
    const embed: Embed = {
      color: COLOR.brand,
      title: headline('ranking', 'Titres honorifiques'),
      description: titles.length
        ? [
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
          ].join('\n\n')
        : NOT_ENABLED,
      footer,
    };
    return i.editReply(reply([embed], siteRow(env.siteUrl, 'titres', 'Équiper un titre')));
  }

  // objectifs
  const c = await progression.getClanOverview(env.prisma, { canFinance: viewer.canFinance, readOnly: true });
  const embed: Embed = {
    color: COLOR.brand,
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
