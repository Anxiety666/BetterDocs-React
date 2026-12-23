import { COLOR, FOOTER, callout, headline, iconThumb, inlineStats, meter, nextStep, problemBlock, subtitle } from './design';
import { commandSheet, isStaffCommand } from './help-sheets';
import {
  PERIOD_CHOICES,
  SORT_CHOICES,
  STATUS_LABEL,
  formatAmountText,
  formatSignedAmountText,
  ratioText,
  type ClanFinanceDashboard,
  type FinanceEntry,
  type FinanceFigures,
  type FinanceLeaderboardPage,
  type HelpEntry,
  type HistoryData,
  type PendingPreview,
  type TreasuryPreview,
  type TreasuryRecorded,
  type TreasurySummary,
  type PlayerIdentity,
  type ProfileData,
  type Recorded,
  bannerImage,
} from '@robrun/core';

/** Représentations JSON de l'API Discord (acceptées telles quelles par discord.js) : aucune dépendance au client pour les tester. */
export interface Embed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
  thumbnail?: { url: string };
  timestamp?: string;
}

export interface Button {
  /** 2 = bouton, 3 = menu déroulant (les menus ont `options` ; ils occupent seuls une rangée). */
  type: 2 | 3;
  style?: 1 | 2 | 3 | 4 | 5;
  label?: string;
  custom_id?: string;
  url?: string;
  disabled?: boolean;
  placeholder?: string;
  options?: { label: string; value: string; description?: string; default?: boolean }[];
}
export interface ActionRow {
  type: 1;
  components: Button[];
}
export interface ReplyPayload {
  embeds: Embed[];
  components: ActionRow[];
  allowedMentions: { parse: [] };
}

export { COLOR, FOOTER } from './design';

// Limites de l'API Discord (un embed dépassant l'une d'elles est REFUSÉ en entier).
const MAX_TITLE = 256;
const MAX_DESCRIPTION = 4000;
const MAX_FIELD_VALUE = 1000;

export const clip = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`);

/** Neutralise le Markdown et les mentions d'un texte saisi par un utilisateur (pseudo, commentaire) avant de l'afficher. */
export function plain(text: string): string {
  return text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\\*_~`|>[\]()#<]/g, (c) => `\\${c}`)
    .replace(/@/g, '@​')
    .replace(/[\r\n]+/g, ' ');
}

export function reply(embeds: Embed[], components: ActionRow[] = []): ReplyPayload {
  return {
    embeds: embeds.map((e) => ({
      ...e,
      ...(e.title ? { title: clip(e.title, MAX_TITLE) } : {}),
      ...(e.description ? { description: clip(e.description, MAX_DESCRIPTION) } : {}),
      ...(e.fields ? { fields: e.fields.map((f) => ({ ...f, value: clip(f.value, MAX_FIELD_VALUE) || '—' })) } : {}),
    })),
    components,
    allowedMentions: { parse: [] },
  };
}

const base = (color: number): Embed => ({ color, footer: { text: FOOTER } });

export function errorEmbed(message: string, title = 'Action impossible', fix?: string): Embed {
  return { ...base(COLOR.danger), title: `⛔ ${title}`, description: fix ? problemBlock({ problem: message, fix }) : message };
}
export function warningEmbed(message: string, title: string): Embed {
  return { ...base(COLOR.warning), title: `⚠️ ${title}`, description: message };
}

const periodLabel = (value: string) => PERIOD_CHOICES.find((p) => p.value === value)?.name ?? value;
const sortLabel = (value: string) => SORT_CHOICES.find((p) => p.value === value)?.name ?? value;
const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const when = (iso: string) => `<t:${unix(iso)}:f>`;

function figuresFields(f: FinanceFigures): NonNullable<Embed['fields']> {
  return [
    {
      name: 'Argent rapporté',
      value: `${formatAmountText(f.earned)}\n${count(f.contributionCount, 'transaction', 'transactions')}`,
      inline: true,
    },
    {
      name: 'Argent dépensé',
      value: `${formatAmountText(f.spent)}\n${count(f.expenseCount, 'transaction', 'transactions')}`,
      inline: true,
    },
    { name: 'Bénéfice net', value: formatSignedAmountText(f.net), inline: true },
    { name: 'Ratio de rentabilité', value: ratioText(f.ratioKind, f.ratio), inline: true },
    { name: 'Statut', value: STATUS_LABEL[f.status], inline: true },
  ];
}

const statusColor = (s: FinanceFigures['status']) =>
  s === 'profitable' ? COLOR.success : s === 'deficit' ? COLOR.danger : s === 'balanced' ? COLOR.warning : COLOR.neutral;

export function profileEmbed(data: ProfileData): Embed {
  if ('notFound' in data) return errorEmbed('Ce joueur est introuvable : il n’est pas connu de la plateforme.', 'Joueur introuvable');
  const { player, view } = data;
  const fields: NonNullable<Embed['fields']> = [];
  if (view.summary) fields.push(...figuresFields(view.summary.finance));
  if (view.ranks) {
    const r = view.ranks;
    const rank = (n: number | null) => (n === null ? '—' : `#${n}`);
    fields.push({
      name: 'Rangs',
      value: [
        `Rentabilité : ${rank(r.ratio)}`,
        `Bénéfice net : ${rank(r.net)}`,
        `Rapporté : ${rank(r.earned)}`,
        `Dépensé : ${rank(r.spent)}`,
      ].join('\n'),
      inline: false,
    });
  }
  const sub = [
    player.robPseudo ? `Pseudo ROB RUN (déclaratif) : **${plain(player.robPseudo)}**` : null,
    player.inGuild ? null : '_A quitté le serveur._',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    ...base(view.summary ? statusColor(view.summary.finance.status) : COLOR.brand),
    title: headline('finance', `Profil financier — ${plain(player.displayName)}`),
    thumbnail: { url: player.avatarUrl },
    ...(sub ? { description: sub } : {}),
    fields,
  };
}

export function financesEmbed(data: ClanFinanceDashboard, siteUrl?: string | null): Embed {
  const s = data.summary;
  const fields: NonNullable<Embed['fields']> = [
    {
      name: 'Argent rapporté',
      value: `${formatAmountText(s.earned)}\n${count(s.contributionCount, 'transaction', 'transactions')}`,
      inline: true,
    },
    {
      name: 'Argent dépensé',
      value: `${formatAmountText(s.spent)}\n${count(s.expenseCount, 'transaction', 'transactions')}`,
      inline: true,
    },
    { name: 'Bénéfice net', value: formatSignedAmountText(s.net), inline: true },
    { name: 'Ratio du clan', value: ratioText(s.ratioKind, s.ratio), inline: true },
    {
      name: 'Joueurs',
      value: [
        `${meter(s.profitable, s.profitable + s.balanced + s.deficit)} **${s.profitable}** rentables`,
        inlineStats([
          ['Équilibrés', String(s.balanced)],
          ['Déficitaires', String(s.deficit)],
          ['Non classés', String(s.unclassified)],
        ]),
      ].join('\n'),
      inline: false,
    },
  ];
  const list = (entries: FinanceEntry[], line: (e: FinanceEntry) => string) =>
    entries.map((e) => `**${e.rank}.** ${medal(e.rank)}${plain(e.displayName)} — ${line(e)}`).join('\n');
  if (data.topContributors?.length) {
    fields.push({ name: 'Meilleurs contributeurs', value: list(data.topContributors, (e) => formatAmountText(e.earned)), inline: false });
  }
  if (data.topProfitability?.length) {
    fields.push({ name: 'Plus rentables', value: list(data.topProfitability, (e) => ratioText(e.ratioKind, e.ratio)), inline: false });
  }
  const net = BigInt(s.net);
  const verdict =
    s.contributionCount + s.expenseCount === 0
      ? callout('help', '**Aucune transaction sur cette période.**')
      : net > 0n
        ? callout('success', '**Période bénéficiaire** : le clan a plus rapporté que dépensé.')
        : net < 0n
          ? callout('warning', '**Période déficitaire** : le clan a plus dépensé que rapporté.')
          : callout('help', '**Période à l’équilibre.**');
  const balanceThumb = iconThumb(siteUrl, 'distinction-contribution');
  return {
    ...base(COLOR.brand),
    ...(balanceThumb ? { thumbnail: balanceThumb } : {}),
    title: headline('finance', `Bilan financier du clan — ${periodLabel(data.period.kind).toLowerCase()}`),
    description: [
      verdict,
      subtitle(
        'Total des transactions saisies (rapporté − dépensé). Ce n’est pas le solde réel de la caisse du clan : pour la caisse, utilisez /banque.',
      ),
    ]
      .filter(Boolean)
      .join('\n'),
    fields,
  };
}

/** Niveau et titre PUBLICS d'un joueur (13.5.1), joints au classement financier par identifiant de membre ; absents si l'identité n'est pas visible. */
export type LeaderboardTags = ReadonlyMap<string, { level: number; title: string | null }>;

export function leaderboardEmbed(data: FinanceLeaderboardPage, tags?: LeaderboardTags, siteUrl?: string | null): Embed {
  const lines = data.entries.map((e) => {
    const detail =
      data.sort === 'net'
        ? formatSignedAmountText(e.net)
        : data.sort === 'earned'
          ? formatAmountText(e.earned)
          : data.sort === 'spent'
            ? formatAmountText(e.spent)
            : data.sort === 'count'
              ? count(e.contributionCount + e.expenseCount, 'transaction', 'transactions')
              : ratioText(e.ratioKind, e.ratio);
    const tag = tags?.get(e.memberId);
    const who = tag && tag.level > 0 ? ` · Niv. ${tag.level}${tag.title ? ` · ${plain(tag.title)}` : ''}` : '';
    return `**${e.rank}.** ${medal(e.rank)}${plain(e.displayName)}${who} — **${detail}**\n↳ rapporté ${formatAmountText(e.earned)} · dépensé ${formatAmountText(e.spent)}`;
  });
  const rankThumb = iconThumb(siteUrl, 'trophee-or');
  return {
    ...base(COLOR.brand),
    ...(rankThumb ? { thumbnail: rankThumb } : {}),
    ...(bannerImage(siteUrl, 'classement') ? { image: bannerImage(siteUrl, 'classement')! } : {}),
    title: headline('ranking', `Classement — ${sortLabel(data.sort).toLowerCase()}`),
    description: lines.length > 0 ? lines.join('\n') : 'Aucun joueur classé sur cette période.',
    fields: [
      { name: 'Période', value: periodLabel(data.period.kind), inline: true },
      { name: 'Page', value: `${data.page} / ${data.pageCount}`, inline: true },
      { name: 'Non classés', value: String(data.unclassified.total), inline: true },
    ],
  };
}

const medal = (rank: number) => (rank === 1 ? '🥇 ' : rank === 2 ? '🥈 ' : rank === 3 ? '🥉 ' : '');
const kindLabel = (k: 'CONTRIBUTION' | 'EXPENSE') => (k === 'CONTRIBUTION' ? 'Rapporté' : 'Dépensé');

export function historyEmbed(data: HistoryData, kind: string): Embed {
  if ('notFound' in data) return errorEmbed('Ce joueur est introuvable : il n’est pas connu de la plateforme.', 'Joueur introuvable');
  const h = data.history;
  const lines = h.items.map((c) => {
    const state = c.status === 'CANCELLED' ? ' ~~annulée~~' : c.revisions.length > 0 ? ' _(corrigée)_' : '';
    const head = `${when(c.contributedAt)} · **${kindLabel(c.kind)}** · ${formatAmountText(c.amount)}${state}`;
    const meta = `↳ par ${plain(c.recordedBy)}${c.comment ? ` — « ${plain(clip(c.comment, 80))} »` : ''}`;
    return `${head}\n${meta}`;
  });
  return {
    ...base(COLOR.info),
    title: headline('finance', `Historique — ${plain(data.player.displayName)}`),
    thumbnail: { url: data.player.avatarUrl },
    description: lines.length > 0 ? lines.join('\n') : 'Aucune transaction.',
    fields: [
      { name: 'Filtre', value: kind === 'all' ? 'Toutes' : kindLabel(kind as 'CONTRIBUTION' | 'EXPENSE'), inline: true },
      { name: 'Page', value: `${h.page} / ${h.pageCount}`, inline: true },
      {
        name: 'Transactions',
        value: `${h.total}${h.cancelledCount > 0 ? ` (dont ${h.cancelledCount} annulée${h.cancelledCount > 1 ? 's' : ''})` : ''}`,
        inline: true,
      },
    ],
  };
}

/** Regroupement des commandes dans /aide (présentation seulement : les droits restent ceux du catalogue). */
const HELP_GROUPS: { title: string; short: string; names: readonly string[] }[] = [
  {
    title: '👤 Profil et finances des joueurs',
    short: 'Profil',
    names: ['profil', 'finances', 'classement', 'historique', 'rapporte', 'depense'],
  },
  { title: '🏦 Banque du clan', short: 'Banque', names: ['banque', 'recette', 'decaissement'] },
  { title: '🌐 Renseignements sur le jeu', short: 'Renseignements', names: ['serveurs', 'joueurs', 'actualites'] },
  { title: '📅 Départ collectif du clan', short: 'Départ', names: ['wipe'] },
  {
    title: '🧠 ZOBIUM INTELLIGENCE',
    short: 'ZOBIUM',
    names: [
      'question',
      'guide',
      'item',
      'cle',
      'arme',
      'comparer',
      'braquage',
      'loot',
      'rentabilite',
      'vehicule',
      'base',
      'recherche',
      'carte',
      'astuce',
      'debutant',
      'police',
      'prison',
      'equipement',
      'progression',
    ],
  },
  { title: '🏆 Progression', short: 'Progression', names: ['niveau', 'succes', 'defis', 'titres', 'objectifs'] },
  { title: '🔗 Pratique', short: 'Pratique', names: ['site', 'aide'] },
];
/** Pages du site proposées en boutons, selon les commandes disponibles (aucun droit nouveau : le site revérifie tout). */
const HELP_LINKS: { command: string; label: string; path: string }[] = [
  { command: 'finances', label: 'Finances', path: '/finances' },
  { command: 'banque', label: 'Banque', path: '/banque' },
  { command: 'serveurs', label: 'Renseignements', path: '/renseignements' },
  { command: 'wipe', label: 'Opérations', path: '/operations' },
  { command: 'equipement', label: 'ZOBIUM STRATEGY', path: '/strategie' },
  { command: 'niveau', label: 'Progression', path: '/progression' },
];

/** Découpe des lignes en champs d'au plus 1 024 caractères (limite Discord) sans couper une ligne. */
function chunkLines(lines: string[], max = 1000): string[] {
  const out: string[] = [];
  let cur = '';
  for (const line of lines) {
    const l = line.length > max ? `${line.slice(0, max - 1)}…` : line;
    if (cur !== '' && cur.length + 1 + l.length > max) {
      out.push(cur);
      cur = l;
    } else cur = cur === '' ? l : `${cur}\n${l}`;
  }
  if (cur !== '') out.push(cur);
  return out;
}

const HELP_CID_PREFIX = 'aide';
/** `aide:<auteur>:<groupe|home>` — réservé à l'auteur de la commande, droits revérifiés à chaque clic. */
export type HelpView = number | 'home' | 'start' | `c:${string}`;
/** `sel` = menu déroulant : la vue vient de la valeur choisie (`home`, `start` ou le numéro de catégorie). */
export function parseHelpCid(customId: string): { userId: string; view: HelpView | 'sel' } | null {
  const m = /^aide:(\d{17,20}):(home|start|sel|\d{1,2})$/u.exec(customId);
  if (!m) return null;
  const v = m[2]!;
  return { userId: m[1]!, view: v === 'home' || v === 'start' || v === 'sel' ? v : Number(v) };
}

/** Valeur d'un menu déroulant d'aide -> vue ; toute valeur inconnue revient à l'accueil. */
export function helpViewFromValue(value: string | undefined): HelpView {
  if (value === 'start') return 'start';
  if (value !== undefined && /^c:[a-z]{2,20}$/u.test(value)) return value as `c:${string}`;
  return value !== undefined && /^\d{1,2}$/u.test(value) ? Number(value) : 'home';
}

/** Commandes à connaître en arrivant (affichées seulement si les droits les permettent) : jamais de droit supplémentaire. */
const HELP_ESSENTIALS = ['aide', 'profil', 'question', 'debutant', 'astuce', 'site'] as const;
/** Exemple concret par catégorie (affiché seulement si la commande est disponible). */
const HELP_EXAMPLES: Record<string, { command: string; example: string }> = {
  Profil: { command: 'profil', example: '`/profil` — votre fiche et vos chiffres.' },
  Banque: { command: 'banque', example: '`/banque` — le solde calculé du clan.' },
  Renseignements: { command: 'serveurs', example: '`/serveurs` — l’état des serveurs du jeu.' },
  Départ: { command: 'wipe', example: '`/wipe infos` — le prochain départ collectif.' },
  ZOBIUM: { command: 'question', example: '`/question Comment gagner de l’argent au début ?`' },
  Pratique: { command: 'site', example: '`/site` — le lien vers le site du clan.' },
};

export function helpEmbed(
  entries: HelpEntry[],
  hiddenCount: number,
  siteUrl: string | null = null,
  nav?: { userId: string; view: HelpView },
): { embed: Embed; components: ActionRow[] } {
  const groups = HELP_GROUPS.map((g, index) => ({ g, index, list: entries.filter((e) => g.names.includes(e.spec.name)) })).filter(
    (x) => x.list.length > 0,
  );
  const start = nav?.view === 'start';
  const sheetName = nav && typeof nav.view === 'string' && nav.view.startsWith('c:') ? nav.view.slice(2) : null;
  const sheetEntry = sheetName ? entries.find((e) => e.spec.name === sheetName) : undefined;
  const sheetGroup = sheetEntry ? groups.find((x) => x.g.names.includes(sheetEntry.spec.name)) : undefined;
  const focus = nav && typeof nav.view === 'number' ? groups.find((x) => x.index === nav.view) : undefined;
  const shown = focus ? [focus] : start ? [] : groups;
  const essentials = entries.filter((e) => (HELP_ESSENTIALS as readonly string[]).includes(e.spec.name));
  const exampleOf = focus ? HELP_EXAMPLES[focus.g.short] : undefined;
  const fields: NonNullable<Embed['fields']> = [
    ...(start && essentials.length > 0
      ? [
          {
            name: '🚀 Pour bien démarrer',
            value:
              chunkLines(HELP_ESSENTIALS.flatMap((n) => essentials.filter((e) => e.spec.name === n).map((e) => e.spec.usage)))[0] ?? '—',
          },
        ]
      : []),
    ...shown.flatMap(({ g, list }) =>
      chunkLines(list.map((e) => (isStaffCommand(e) ? `🛡️ ${e.spec.usage}` : e.spec.usage))).map((value, k) => ({
        name: k === 0 ? g.title : `${g.title} (suite)`,
        value,
      })),
    ),
  ];
  const hiddenField =
    hiddenCount > 0 && !focus && !start
      ? [
          {
            name: 'Droits insuffisants',
            value: `${count(hiddenCount, 'autre commande n’est', 'autres commandes ne sont')} pas accessible${hiddenCount > 1 ? 's' : ''} avec vos rôles actuels.`,
          },
        ]
      : [];
  const botThumb = iconThumb(siteUrl, 'bot-embleme');
  const welcomeBanner = bannerImage(siteUrl, 'accueil');
  const hasStaff = !start && shown.some((x) => x.list.some(isStaffCommand));
  const embed: Embed = {
    ...base(COLOR.brand),
    title: focus ? `El Zobbot — aide · ${focus.g.short}` : start ? 'El Zobbot — premiers pas' : 'El Zobbot — aide',
    description:
      entries.length === 0
        ? 'Aucune commande n’est disponible avec vos droits actuels.'
        : start
          ? 'Les commandes à connaître pour commencer. Tapez `/` puis le nom : Discord vous guide pour chaque option, et les réponses restent privées.'
          : focus
            ? `Tapez \`/\` puis le nom de la commande : Discord vous guide pour chaque option. Les réponses sont privées par défaut.${
                exampleOf && entries.some((e) => e.spec.name === exampleOf.command) ? `\n**Exemple** : ${exampleOf.example}` : ''
              }`
            : 'Voici les commandes que vos rôles vous permettent d’utiliser. Les réponses sont privées par défaut.' +
              (nav ? ' Choisissez une catégorie ci-dessous pour la voir en détail.' : ''),
    ...(fields.length > 0 || hiddenField.length > 0 ? { fields: [...fields, ...hiddenField] } : {}),
    ...(botThumb ? { thumbnail: botThumb } : {}),
    ...(start && welcomeBanner ? { image: welcomeBanner } : {}),
    ...(!start && !focus && bannerImage(siteUrl, 'aide') ? { image: bannerImage(siteUrl, 'aide')! } : {}),
  };
  if (hasStaff && embed.description)
    embed.description += '\n🛡️ = commande réservée au staff. Choisissez une commande dans le menu pour voir sa fiche avec des exemples.';
  const rows: ActionRow[] = [];
  const cmdMenu = (g: { list: HelpEntry[] } | undefined, current?: string): Button | null =>
    nav && g && g.list.length > 0
      ? {
          type: 3,
          custom_id: `${HELP_CID_PREFIX}:${nav.userId}:sel`,
          placeholder: 'Voir la fiche d’une commande',
          options: g.list.slice(0, 25).map((e) => ({
            label: `/${e.spec.name}${isStaffCommand(e) ? ' · staff' : ''}`,
            value: `c:${e.spec.name}`,
            description: clip(e.spec.description, 100),
            default: current === e.spec.name,
          })),
        }
      : null;
  if (nav && sheetEntry) {
    const sheet = commandSheet(sheetEntry);
    const sheetEmbed: Embed = {
      ...base(isStaffCommand(sheetEntry) ? COLOR.warning : COLOR.brand),
      title: `❓ Fiche — ${sheet.title}`,
      description: sheet.description,
      fields: sheet.fields,
    };
    const menu = cmdMenu(sheetGroup, sheetEntry.spec.name);
    const back: Button[] = [
      {
        type: 2,
        style: 2,
        label: sheetGroup ? `← ${sheetGroup.g.short}` : '← Aide',
        custom_id: `${HELP_CID_PREFIX}:${nav.userId}:${sheetGroup ? sheetGroup.index : 'home'}`,
      },
      { type: 2, style: 2, label: 'Accueil', custom_id: `${HELP_CID_PREFIX}:${nav.userId}:home` },
    ];
    return {
      embed: sheetEmbed,
      components: [...(menu ? [{ type: 1 as const, components: [menu] }] : []), { type: 1 as const, components: back }],
    };
  }
  if (nav && groups.length > 0) {
    const current = focus ? String(focus.index) : start ? 'start' : 'home';
    const menu: Button = {
      type: 3,
      custom_id: `${HELP_CID_PREFIX}:${nav.userId}:sel`,
      placeholder: 'Choisir une catégorie',
      options: [
        { label: 'Accueil — toutes les commandes', value: 'home', default: current === 'home' },
        { label: 'Premiers pas', value: 'start', description: 'Les commandes à connaître pour commencer', default: current === 'start' },
        ...groups.map(({ g, index }) => ({
          label: g.short,
          value: String(index),
          description: clip(g.title.replace(/^\S+\s/u, ''), 100),
          default: current === String(index),
        })),
      ],
    };
    rows.push({ type: 1, components: [menu] });
    const catMenu = cmdMenu(focus);
    if (catMenu) rows.push({ type: 1, components: [catMenu] });
    const cats: Button[] = [
      ...(start || focus
        ? [{ type: 2 as const, style: 2 as const, label: 'Tout', custom_id: `${HELP_CID_PREFIX}:${nav.userId}:home` }]
        : []),
      ...(start
        ? []
        : [{ type: 2 as const, style: 2 as const, label: 'Premiers pas', custom_id: `${HELP_CID_PREFIX}:${nav.userId}:start` }]),
      ...[...groups]
        .sort((x, y) => Number(y.index === focus?.index) - Number(x.index === focus?.index))
        .map(({ g, index }) => ({
          type: 2 as const,
          style: focus?.index === index ? (1 as const) : (2 as const),
          label: g.short,
          custom_id: `${HELP_CID_PREFIX}:${nav.userId}:${index}`,
          ...(focus?.index === index ? { disabled: true } : {}),
        })),
    ];
    for (let k = 0; k < cats.length && rows.length < (catMenu ? 3 : 4); k += 5) rows.push({ type: 1, components: cats.slice(k, k + 5) });
  }
  const available = new Set(entries.map((e) => e.spec.name as string));
  // Académie et encyclopédie : seulement dans l'aide interactive et si les commandes de savoir sont accessibles (le site revérifie les droits).
  const learn =
    nav && available.has('question')
      ? [
          { label: 'Académie', path: '/academie' },
          { label: 'Encyclopédie', path: '/encyclopedie' },
        ]
      : [];
  const buttons: Button[] = siteUrl
    ? [
        { type: 2, style: 5, label: 'Ouvrir le site', url: siteUrl },
        ...HELP_LINKS.filter((l) => available.has(l.command)).map((l) => ({
          type: 2 as const,
          style: 5 as const,
          label: l.label,
          url: `${siteUrl}${l.path}`,
        })),
        ...learn.map((l) => ({ type: 2 as const, style: 5 as const, label: l.label, url: `${siteUrl}${l.path}` })),
      ]
    : [];
  // Une rangée Discord porte au plus 5 boutons : les liens du site sont répartis sur au plus deux rangées.
  const linkRows: ActionRow[] = [];
  for (let k = 0; k < buttons.length && linkRows.length < 2; k += 5) linkRows.push({ type: 1, components: buttons.slice(k, k + 5) });
  return { embed, components: nav ? [...rows, ...linkRows].slice(0, 5) : linkRows };
}

export function siteEmbed(url: string | null, canOpen: boolean): { embed: Embed; components: ActionRow[] } {
  if (!url) {
    return {
      embed: warningEmbed(
        'Le lien du site n’est pas configuré (variable `SITE_URL` du bot). Demandez à un administrateur.',
        'Lien indisponible',
      ),
      components: [],
    };
  }
  return {
    embed: {
      ...base(COLOR.brand),
      title: 'Site privé du clan',
      url,
      description: canOpen
        ? `Connectez-vous avec votre compte Discord : ${url}`
        : `Connectez-vous avec votre compte Discord : ${url}\n_Vos rôles actuels ne donnent pas encore accès à l’espace privé._`,
    },
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir le site', url }] }],
  };
}

export const CONFIRM_PREFIX = 'rr';
const confirmId = (pendingId: string) => `${CONFIRM_PREFIX}:ok:${pendingId}`;
const cancelId = (pendingId: string) => `${CONFIRM_PREFIX}:no:${pendingId}`;

export function confirmationEmbed(p: PendingPreview): { embed: Embed; components: ActionRow[] } {
  const verb = p.kind === 'CONTRIBUTION' ? 'rapporté' : 'dépensé';
  return {
    embed: {
      ...base(COLOR.warning),
      title: headline('warning', `Confirmer l’enregistrement d’argent ${verb}`),
      description: 'Vérifiez les informations ci-dessous. **Rien n’est enregistré tant que vous n’avez pas confirmé.**',
      fields: [
        { name: 'Joueur', value: plain(p.player.displayName), inline: true },
        { name: 'Type', value: kindLabel(p.kind), inline: true },
        { name: 'Montant', value: formatAmountText(p.amount), inline: true },
        { name: 'Commentaire', value: p.comment ? plain(p.comment) : '—', inline: false },
        { name: 'Expire', value: `<t:${unix(p.expiresAt)}:R>`, inline: true },
      ],
    },
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: 'Confirmer', custom_id: confirmId(p.pendingId) },
          { type: 2, style: 2, label: 'Annuler', custom_id: cancelId(p.pendingId) },
        ],
      },
    ],
  };
}

export function recordedEmbed(r: Recorded): Embed {
  const verb = r.kind === 'CONTRIBUTION' ? 'rapporté' : 'dépensé';
  return {
    ...base(COLOR.success),
    title: r.duplicate ? '✅ Déjà enregistré' : `✅ Argent ${verb} enregistré`,
    description: r.duplicate
      ? callout('success', 'Cette demande avait déjà été enregistrée : **rien n’a été écrit une seconde fois**.')
      : [
          callout('success', `**${formatAmountText(r.contribution.amount)}** ${verb} pour **${plain(r.player.displayName)}**.`),
          nextStep('/profil montre son bilan mis à jour ; une erreur se corrige depuis le site, avec un motif.'),
        ].join('\n'),
    fields: [
      { name: 'Joueur', value: plain(r.player.displayName), inline: true },
      { name: 'Type', value: kindLabel(r.kind), inline: true },
      { name: 'Montant', value: formatAmountText(r.contribution.amount), inline: true },
      ...(r.contribution.comment ? [{ name: 'Commentaire', value: plain(r.contribution.comment), inline: false }] : []),
      { name: 'Enregistré', value: when(r.contribution.recordedAt), inline: true },
    ],
  };
}

// ------------------------------------------------------------------------------------------------------ trésorerie (phase 5)

export const TREASURY_CONFIRM_PREFIX = 'rt';
const treasuryConfirmId = (pendingId: string) => `${TREASURY_CONFIRM_PREFIX}:ok:${pendingId}`;
const treasuryCancelId = (pendingId: string) => `${TREASURY_CONFIRM_PREFIX}:no:${pendingId}`;

const BANK_NOTE =
  'Solde **calculé par le site** à partir de la caisse déclarée et des opérations saisies : ce n’est pas le solde lu dans ROB RUN (le jeu n’est pas interrogé).';

export function bankEmbed(s: TreasurySummary, periodKind: string, siteUrl?: string | null): Embed {
  if (!s.initialized || s.balance === null || !s.initialization) {
    return {
      ...base(COLOR.warning),
      title: '🏦 Banque du clan — caisse non initialisée',
      description:
        'Le fondateur doit d’abord déclarer le montant réellement disponible en jeu depuis la page **Banque** du site. Aucun solde n’est affiché tant que ce n’est pas fait.',
    };
  }
  const fields: NonNullable<Embed['fields']> = [
    { name: 'Solde calculé', value: formatAmountText(s.balance), inline: true },
    {
      name: 'Solde initial déclaré',
      value: `${formatAmountText(s.initialization.amount)}\nau ${when(s.initialization.effectiveAt)}`,
      inline: true,
    },
  ];
  if (s.periodApplicable) {
    fields.push(
      {
        name: `Recettes (${periodLabel(periodKind).toLowerCase()})`,
        value: `${formatAmountText(s.totals.income)}\n${count(s.totals.incomeCount, 'opération', 'opérations')}`,
        inline: true,
      },
      {
        name: `Dépenses (${periodLabel(periodKind).toLowerCase()})`,
        value: `${formatAmountText(s.totals.expense)}\n${count(s.totals.expenseCount, 'opération', 'opérations')}`,
        inline: true,
      },
      { name: 'Variation de la période', value: formatSignedAmountText(s.totals.net), inline: true },
    );
    if (s.totals.adjustmentCount > 0)
      fields.push({
        name: 'Régularisations',
        value: `${formatSignedAmountText(s.totals.adjustmentNet)}\n${count(s.totals.adjustmentCount, 'opération', 'opérations')}`,
        inline: true,
      });
    const top = s.expensesByCategory.slice(0, 5);
    if (top.length > 0)
      fields.push({
        name: 'Dépenses par catégorie',
        value: top.map((c) => `${plain(c.name)} — ${formatAmountText(c.amount)} (${Math.round(c.sharePermille / 10)} %)`).join('\n'),
        inline: false,
      });
  } else {
    fields.push({
      name: 'Période',
      value: 'Cette période se termine avant l’initialisation de la caisse : aucune opération n’est comptée.',
      inline: false,
    });
  }
  const bankThumb = iconThumb(siteUrl, 'univers-banque');
  return {
    ...base(COLOR.brand),
    ...(bankThumb ? { thumbnail: bankThumb } : {}),
    title: `🏦 Banque du clan — ${periodLabel(periodKind).toLowerCase()}`,
    description: BANK_NOTE,
    fields,
  };
}

const treasuryVerb = (k: 'INCOME' | 'EXPENSE') => (k === 'INCOME' ? 'recette collective' : 'dépense collective');

export function treasuryConfirmationEmbed(p: TreasuryPreview): { embed: Embed; components: ActionRow[] } {
  return {
    embed: {
      ...base(COLOR.warning),
      title: headline('warning', `Confirmer la ${treasuryVerb(p.kind)}`),
      description: 'Vérifiez les informations ci-dessous. **Rien n’est enregistré tant que vous n’avez pas confirmé.**',
      fields: [
        { name: 'Type', value: p.kind === 'INCOME' ? 'Recette' : 'Dépense', inline: true },
        { name: 'Montant', value: formatAmountText(p.amount), inline: true },
        { name: 'Catégorie', value: plain(p.category.name), inline: true },
        { name: 'Commentaire', value: p.comment ? plain(p.comment) : '—', inline: false },
        { name: 'Expire', value: `<t:${unix(p.expiresAt)}:R>`, inline: true },
      ],
    },
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: 'Confirmer', custom_id: treasuryConfirmId(p.pendingId) },
          { type: 2, style: 2, label: 'Annuler', custom_id: treasuryCancelId(p.pendingId) },
        ],
      },
    ],
  };
}

export function treasuryRecordedEmbed(r: TreasuryRecorded): Embed {
  return {
    ...base(COLOR.success),
    title: r.duplicate ? '✅ Déjà enregistré' : `✅ ${treasuryVerb(r.kind).replace(/^./, (c) => c.toUpperCase())} enregistrée`,
    description: r.duplicate
      ? callout('success', 'Cette demande avait déjà été enregistrée : **rien n’a été écrit une seconde fois**.')
      : [
          callout('success', `**${formatAmountText(r.entry.amount)}** ${treasuryVerb(r.kind)} dans la caisse du clan.`),
          nextStep('/banque affiche le solde calculé mis à jour ; une erreur se corrige depuis le site, avec un motif.'),
        ].join('\n'),
    fields: [
      { name: 'Montant', value: formatAmountText(r.entry.amount), inline: true },
      { name: 'Catégorie', value: plain(r.entry.categoryName ?? '—'), inline: true },
      ...(r.entry.comment ? [{ name: 'Commentaire', value: plain(r.entry.comment), inline: false }] : []),
      ...(r.balance !== null ? [{ name: 'Solde calculé de la caisse', value: formatAmountText(r.balance), inline: true }] : []),
      { name: 'Enregistré', value: when(r.entry.recordedAt), inline: true },
    ],
  };
}

export const cancelledEmbed = (): Embed => ({
  ...base(COLOR.neutral),
  title: '↩️ Demande annulée',
  description: ['**Rien n’a été enregistré.**', nextStep('refaites la commande si vous voulez recommencer.')].join('\n'),
});

export function invalidEmbed(issues: { field: string; message: string }[] | undefined): Embed {
  return errorEmbed(
    issues?.length ? issues.map((i) => `• **${i.field}** : ${i.message}`).join('\n') : 'Certaines informations sont invalides.',
    'Informations invalides',
    'corrigez le champ indiqué puis relancez la commande ; rien n’a été enregistré.',
  );
}

export function publishedEmbed(): Embed {
  return { ...base(COLOR.success), title: headline('success', 'Réponse publiée'), description: 'La réponse a été publiée dans le salon.' };
}

export type { PlayerIdentity };
