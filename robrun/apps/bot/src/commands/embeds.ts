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
  type PlayerIdentity,
  type ProfileData,
  type Recorded,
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
  type: 2;
  style: 1 | 2 | 3 | 4 | 5;
  label: string;
  custom_id?: string;
  url?: string;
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

export const COLOR = {
  brand: 0xc0392b,
  success: 0x2e8b57,
  warning: 0xd68910,
  danger: 0xb03a2e,
  info: 0x5865f2,
  neutral: 0x6b7280,
} as const;
export const FOOTER = 'ROB RUN · argent virtuel du jeu';

// Limites de l'API Discord (un embed dépassant l'une d'elles est REFUSÉ en entier).
const MAX_TITLE = 256;
const MAX_DESCRIPTION = 4000;
const MAX_FIELD_VALUE = 1000;

export const clip = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`);

/** Neutralise le Markdown et les mentions d'un texte saisi par un utilisateur (pseudo, commentaire) avant de l'afficher. */
export function plain(text: string): string {
  return text
    .replace(/[\\*_~`|>[\]()#]/g, (c) => `\\${c}`)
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

export function errorEmbed(message: string, title = 'Action impossible'): Embed {
  return { ...base(COLOR.danger), title: `⛔ ${title}`, description: message };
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
    title: `Profil financier — ${plain(player.displayName)}`,
    thumbnail: { url: player.avatarUrl },
    ...(sub ? { description: sub } : {}),
    fields,
  };
}

export function financesEmbed(data: ClanFinanceDashboard): Embed {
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
      value: `Rentables : ${s.profitable}\nÉquilibrés : ${s.balanced}\nDéficitaires : ${s.deficit}\nNon classés : ${s.unclassified}`,
      inline: true,
    },
  ];
  const list = (entries: FinanceEntry[], line: (e: FinanceEntry) => string) =>
    entries.map((e) => `**${e.rank}.** ${plain(e.displayName)} — ${line(e)}`).join('\n');
  if (data.topContributors?.length) {
    fields.push({ name: 'Meilleurs contributeurs', value: list(data.topContributors, (e) => formatAmountText(e.earned)), inline: false });
  }
  if (data.topProfitability?.length) {
    fields.push({ name: 'Plus rentables', value: list(data.topProfitability, (e) => ratioText(e.ratioKind, e.ratio)), inline: false });
  }
  return {
    ...base(COLOR.brand),
    title: `Bilan financier du clan — ${periodLabel(data.period.kind).toLowerCase()}`,
    description: 'Total des transactions saisies (rapporté − dépensé) : ce n’est **pas** le solde réel de la caisse du clan.',
    fields,
  };
}

export function leaderboardEmbed(data: FinanceLeaderboardPage): Embed {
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
    return `**${e.rank}.** ${plain(e.displayName)} — ${detail}\n↳ rapporté ${formatAmountText(e.earned)} · dépensé ${formatAmountText(e.spent)}`;
  });
  return {
    ...base(COLOR.brand),
    title: `Classement — ${sortLabel(data.sort).toLowerCase()}`,
    description: lines.length > 0 ? lines.join('\n') : 'Aucun joueur classé sur cette période.',
    fields: [
      { name: 'Période', value: periodLabel(data.period.kind), inline: true },
      { name: 'Page', value: `${data.page} / ${data.pageCount}`, inline: true },
      { name: 'Non classés', value: String(data.unclassified.total), inline: true },
    ],
  };
}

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
    title: `Historique — ${plain(data.player.displayName)}`,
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

export function helpEmbed(entries: HelpEntry[], hiddenCount: number): Embed {
  return {
    ...base(COLOR.info),
    title: 'Commandes disponibles',
    description: entries.map((e) => e.spec.usage).join('\n') || 'Aucune commande n’est disponible avec vos droits actuels.',
    ...(hiddenCount > 0
      ? {
          fields: [
            {
              name: 'Droits insuffisants',
              value: `${count(hiddenCount, 'autre commande n’est', 'autres commandes ne sont')} pas accessible${hiddenCount > 1 ? 's' : ''} avec vos rôles actuels.`,
            },
          ],
        }
      : {}),
  };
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
export const confirmId = (pendingId: string) => `${CONFIRM_PREFIX}:ok:${pendingId}`;
export const cancelId = (pendingId: string) => `${CONFIRM_PREFIX}:no:${pendingId}`;

export function confirmationEmbed(p: PendingPreview): { embed: Embed; components: ActionRow[] } {
  const verb = p.kind === 'CONTRIBUTION' ? 'rapporté' : 'dépensé';
  return {
    embed: {
      ...base(COLOR.warning),
      title: `Confirmer l’enregistrement d’argent ${verb}`,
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
    description: r.duplicate ? 'Cette demande avait déjà été enregistrée : **rien n’a été écrit une seconde fois**.' : undefined,
    fields: [
      { name: 'Joueur', value: plain(r.player.displayName), inline: true },
      { name: 'Type', value: kindLabel(r.kind), inline: true },
      { name: 'Montant', value: formatAmountText(r.contribution.amount), inline: true },
      ...(r.contribution.comment ? [{ name: 'Commentaire', value: plain(r.contribution.comment), inline: false }] : []),
      { name: 'Enregistré', value: when(r.contribution.recordedAt), inline: true },
    ],
  };
}

export const cancelledEmbed = (): Embed => ({ ...base(COLOR.neutral), title: 'Demande annulée', description: 'Rien n’a été enregistré.' });

export function invalidEmbed(issues: { field: string; message: string }[] | undefined): Embed {
  return errorEmbed(
    issues?.length ? issues.map((i) => `• **${i.field}** : ${i.message}`).join('\n') : 'Certaines informations sont invalides.',
    'Informations invalides',
  );
}

export function publishedEmbed(): Embed {
  return { ...base(COLOR.success), title: 'Réponse publiée', description: 'La réponse a été publiée dans le salon.' };
}

export type { PlayerIdentity };
