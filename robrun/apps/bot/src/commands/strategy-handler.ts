import {
  discordItems,
  firstThumb,
  fmtMoney,
  itemLink,
  runEquipmentCommand,
  runProgressionCommand,
  type CommandEnv,
  type CommandName,
} from '@robrun/core';
import { COLOR, FOOTER, errorEmbed, plain, reply, type ActionRow, type Embed } from './embeds';
import type { CommandInteractionLike } from './handler';

/**
 * `/equipement` et `/progression` : calculs de ZOBIUM STRATEGY (services du cœur, pas le moteur conversationnel), lecture seule des fiches
 * publiées, réponses privées. Le site (`/strategie`) détaille et permet de comparer ; rien n'est écrit, aucune donnée de membre n'est lue.
 */
const NOTE = 'Estimations à partir des fiches publiées · hypothèses détaillées sur le site';

function siteRow(siteUrl: string | null, tab: string): ActionRow[] {
  return siteUrl
    ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir ZOBIUM STRATEGY', url: `${siteUrl}/strategie?onglet=${tab}` }] }]
    : [];
}

export async function runStrategyCommandInteraction(env: CommandEnv, i: CommandInteractionLike, name: CommandName): Promise<void> {
  if (name === 'equipement') {
    const r = await runEquipmentCommand(env.prisma, { budget: i.option.string('budget'), style: i.option.string('style') });
    if (!r.ok) return i.editReply(reply([errorEmbed(r.message, 'Précision nécessaire')]));
    const l = r.loadout;
    // Vignette et liens : catalogue central seulement (image validée, fiche publiée) ; silhouettes jamais envoyées.
    const items = await discordItems(
      env.prisma,
      l.lines.flatMap((x) => (x.slug ? [x.slug] : [])),
      env.siteUrl,
    ).catch(() => []);
    const bySlug = new Map(items.map((i) => [i.slug, i]));
    const thumb = firstThumb(l.lines.flatMap((x) => (x.slug && bySlug.get(x.slug) ? [bySlug.get(x.slug)!] : [])));
    const nameOf = (slug: string | null, name: string): string => (slug ? itemLink(name, bySlug.get(slug)?.url ?? null) : plain(name));
    const embed: Embed = {
      color: COLOR.brand,
      title: `Équipement pour ${fmtMoney(l.budget)}`,
      description: l.lines
        .map(
          (x) =>
            `**${plain(x.slot)}** : ${nameOf(x.slug, x.name)} — ${x.cost !== null ? fmtMoney(x.cost) : 'prix non documenté'}${
              x.cheaper ? ` _(moins cher : ${plain(x.cheaper.name)}, ${fmtMoney(x.cheaper.cost)})_` : ''
            }`,
        )
        .join('\n'),
      fields: [
        { name: 'Total', value: fmtMoney(l.total), inline: true },
        { name: 'Reste', value: fmtMoney(l.remaining), inline: true },
        ...(l.warnings.length ? [{ name: 'À savoir', value: l.warnings.map((w) => `• ${plain(w)}`).join('\n'), inline: false }] : []),
      ],
      ...(thumb ? { thumbnail: { url: thumb } } : {}),
      footer: { text: `${NOTE} · ${FOOTER}` },
    };
    return i.editReply(reply([embed], siteRow(env.siteUrl, 'equipement')));
  }
  const r = await runProgressionCommand(env.prisma, { objectifs: i.option.string('objectifs') });
  if (!r.ok) return i.editReply(reply([errorEmbed(r.message, 'Précision nécessaire')]));
  const p = r.progression;
  const embed: Embed = {
    color: COLOR.brand,
    title: 'Progression conseillée',
    description: p.steps.map((s) => `**${s.order}.** ${plain(s.name)} — ${fmtMoney(s.subtotal)}\n_${plain(s.note)}_`).join('\n'),
    fields: [
      { name: 'Coût total connu', value: fmtMoney(p.total), inline: true },
      ...(p.prerequisites.length
        ? [
            {
              name: 'Prérequis documentés',
              value: p.prerequisites.map((x) => `• ${plain(x.goal)} : ${plain(x.requires.join(', '))}`).join('\n'),
              inline: false,
            },
          ]
        : []),
      ...(p.unknown.length || r.unresolved.length
        ? [
            {
              name: 'Non pris en compte',
              value: [
                ...p.unknown.map((u) => `${plain(u)} (coût non documenté)`),
                ...r.unresolved.map((u) => `${plain(u)} (non reconnu)`),
              ].join('\n'),
              inline: false,
            },
          ]
        : []),
    ],
    footer: { text: `${NOTE} · ${FOOTER}` },
  };
  return i.editReply(reply([embed], siteRow(env.siteUrl, 'progression')));
}
