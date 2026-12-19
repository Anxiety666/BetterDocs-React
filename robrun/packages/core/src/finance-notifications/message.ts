import type { Db } from '@robrun/db';
import { MESSAGE_ICON, iconThumbnail } from '../discord/icon-thumb';
import { formatAmountText } from '../contributions/format';
import type { DiscordMessageBody } from '../discord/types';
import { escapeMarkdown } from '../events/embed';
import type { ChannelKind, EventKind, SourceType } from './constants';

/**
 * Message Discord d'une opération financière. Construit À L'ENVOI depuis les données réelles (la file ne garde que des identifiants).
 * Couleurs : vert = ajout, rouge = retrait, orange = correction, annulation ou écriture passée par une correction.
 * Toute valeur libre est neutralisée (mentions et Markdown) ; `allowed_mentions` est vide : jamais de notification de personne.
 */
export const COLORS = { addition: 0x2ecc71, withdrawal: 0xe74c3c, correction: 0xe67e22, test: 0x95a5a6 } as const;
const LIMIT = { name: 80, reason: 300, field: 1000 } as const;

export interface FinancialMessageInput {
  channelKind: ChannelKind;
  eventKind: EventKind;
  scope: 'MEMBER' | 'BANK';
  /** Intitulé de l'opération (ex. « Contribution rapportée »). */
  typeLabel: string;
  /** Joueur (portée MEMBER) ou catégorie (portée BANK). */
  subject: string;
  amount: string;
  /** Montant avant correction / annulation. */
  previousAmount: string | null;
  responsible: string;
  at: Date;
  sessionName: string | null;
  reference: string;
  /** Écriture créée par une correction (ajout ou reprise) : « Ajout par correction » / « Reprise après annulation ». */
  correctionAction: 'ADD' | 'REDO' | null;
  /** Motif ou commentaire : déjà filtré (vide si la publication du motif n'est pas autorisée). */
  reason: string | null;
  siteName: string;
  siteUrl: string | null;
  /** Repère court (début du nonce) écrit en pied de message : permet de reconnaître un envoi déjà fait après une coupure. */
  marker?: string | null;
}

/** Début du pied de message qui identifie une notification (jamais de donnée financière ni personnelle). */
export const MARKER_PREFIX = 'Notification n° ';

const clip = (text: string, max: number) => {
  const chars = [...text];
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`;
};
const safe = (text: string, max: number) => clip(escapeMarkdown(text.replace(/\s+/g, ' ').trim()), max);

export function isCorrection(i: Pick<FinancialMessageInput, 'eventKind' | 'correctionAction'>): boolean {
  return i.eventKind !== 'CREATED' || i.correctionAction !== null;
}

export function colorFor(i: Pick<FinancialMessageInput, 'eventKind' | 'correctionAction' | 'channelKind'>): number {
  if (isCorrection(i)) return COLORS.correction;
  return i.channelKind === 'ADDITIONS' ? COLORS.addition : COLORS.withdrawal;
}

function headline(i: FinancialMessageInput): string {
  if (i.eventKind === 'CANCELLED') return `Annulation — ${i.typeLabel}`;
  if (i.eventKind === 'CORRECTED') return `Correction — ${i.typeLabel}`;
  if (i.correctionAction === 'REDO') return `Reprise après annulation — ${i.typeLabel}`;
  if (i.correctionAction === 'ADD') return `Ajout par correction — ${i.typeLabel}`;
  return i.typeLabel;
}

/** Phrase de synthèse en tête du message : ce qui s'est passé, lisible sans parcourir les champs. */
function leadLine(i: FinancialMessageInput): string {
  const who = safe(i.subject, LIMIT.name) || '—';
  const target = i.scope === 'MEMBER' ? `pour **${who}**` : `(${who})`;
  const amount = formatAmountText(i.amount);
  if (i.eventKind === 'CANCELLED') return `↩️ Opération annulée : **${amount}** ne compte plus ${target}.`;
  if (i.eventKind === 'CORRECTED' && i.previousAmount !== null)
    return `✏️ Montant corrigé ${target} : ~~${formatAmountText(i.previousAmount)}~~ → **${amount}**.`;
  if (i.correctionAction === 'REDO') return `🔁 Opération reprise après annulation : **${amount}** ${target}.`;
  return i.channelKind === 'ADDITIONS' ? `📥 **${amount}** ajoutés ${target}.` : `📤 **${amount}** retirés ${target}.`;
}

export function buildFinancialMessage(i: FinancialMessageInput): DiscordMessageBody {
  const fields: { name: string; value: string; inline: boolean }[] = [
    { name: i.scope === 'MEMBER' ? 'Joueur' : 'Catégorie', value: safe(i.subject, LIMIT.name) || '—', inline: true },
    {
      name: 'Montant',
      value: i.eventKind === 'CANCELLED' ? `~~${formatAmountText(i.amount)}~~` : formatAmountText(i.amount),
      inline: true,
    },
  ];
  if (i.previousAmount !== null && i.eventKind === 'CORRECTED')
    fields.push({ name: 'Ancien montant', value: formatAmountText(i.previousAmount), inline: true });
  fields.push({ name: 'Responsable', value: safe(i.responsible, LIMIT.name) || '—', inline: true });
  if (i.sessionName) fields.push({ name: 'Session de jeu', value: safe(i.sessionName, LIMIT.name), inline: true });
  fields.push({ name: 'Référence', value: `\`${i.reference.replace(/[^A-Za-z0-9_-]/g, '').slice(-10)}\``, inline: true });
  if (i.reason) fields.push({ name: 'Motif', value: safe(i.reason, LIMIT.reason), inline: false });
  const embed: Record<string, unknown> = {
    title: clip(headline(i), 256),
    description: leadLine(i),
    color: colorFor(i),
    author: { name: safe(`${i.siteName} · ${i.channelKind === 'ADDITIONS' ? 'Ajout' : 'Retrait'}`, 256) },
    fields,
    timestamp: i.at.toISOString(),
  };
  if (i.marker) embed.footer = { text: `${MARKER_PREFIX}${i.marker.replace(/[^a-f0-9]/gi, '').slice(0, 12)}` };
  if (i.siteUrl) embed.url = `${i.siteUrl}/${i.scope === 'MEMBER' ? 'finances' : 'banque'}`;
  const thumb = iconThumbnail(i.siteUrl, MESSAGE_ICON.financeNotification);
  if (thumb) embed.thumbnail = thumb;
  return { embeds: [embed], allowed_mentions: { parse: [], roles: [] } };
}

/** Message de test : aucune donnée financière, uniquement ce qui sert à vérifier le salon et les droits du bot. */
export function buildTestMessage(p: { channelKind: ChannelKind; siteName: string; by: string }): DiscordMessageBody {
  return {
    embeds: [
      {
        title: 'Message de test — notifications financières',
        description: `Ce salon recevra les ${p.channelKind === 'ADDITIONS' ? 'ajouts' : 'retraits'} validés. Aucune opération réelle n’est concernée.`,
        color: COLORS.test,
        author: { name: safe(p.siteName, 256) },
        footer: { text: clip(`Test demandé par ${escapeMarkdown(p.by)}`, 256) },
        timestamp: new Date().toISOString(),
      },
    ],
    allowed_mentions: { parse: [], roles: [] },
  };
}

interface Source {
  sourceType: SourceType;
  sourceId: string;
  eventKey: string;
  eventKind: EventKind;
  channelKind: ChannelKind;
  sessionId: string | null;
}

/**
 * Charge l'opération réelle et prépare le message. `null` si elle n'existe plus. Le motif n'est lu QUE si `includeReason` est vrai :
 * il ne transite alors par aucune étape intermédiaire. Corrections : le motif est celui de la révision ou de la trace de correction.
 */
export async function loadFinancialMessage(
  db: Db,
  n: Source,
  opts: { includeReason: boolean; siteName: string; siteUrl: string | null },
): Promise<FinancialMessageInput | null> {
  const revisionId = n.eventKey.startsWith('R:') ? n.eventKey.slice(2) : null;
  const common = { channelKind: n.channelKind, eventKind: n.eventKind, siteName: opts.siteName, siteUrl: opts.siteUrl };
  if (n.sourceType === 'CONTRIBUTION') {
    const c = await db.contribution.findUnique({
      where: { id: n.sourceId },
      include: { member: { select: { username: true, globalName: true, robPseudo: true } }, session: { select: { name: true } } },
    });
    if (!c) return null;
    const rev = revisionId ? await db.contributionRevision.findUnique({ where: { id: revisionId } }) : null;
    if (revisionId && !rev) return null;
    const trace = n.eventKind === 'CREATED' ? await db.financialCorrection.findUnique({ where: { contributionId: c.id } }) : null;
    const action = trace && (trace.action === 'ADD' || trace.action === 'REDO') ? trace.action : null;
    return {
      ...common,
      scope: 'MEMBER',
      typeLabel: c.kind === 'CONTRIBUTION' ? 'Argent rapporté' : 'Argent dépensé pour le joueur',
      subject: c.member.robPseudo ?? c.member.globalName ?? c.member.username,
      amount: (rev ? (rev.newAmount ?? rev.previousAmount) : c.amount).toFixed(0),
      previousAmount: rev ? rev.previousAmount.toFixed(0) : null,
      responsible: rev ? rev.byName : (trace?.byName ?? c.recordedByName),
      at: rev ? rev.at : (trace?.at ?? c.recordedAt),
      sessionName: c.session?.name ?? null,
      reference: c.id,
      correctionAction: action,
      reason: opts.includeReason ? (rev ? rev.reason : (trace?.reason ?? c.comment)) : null,
    };
  }
  const e = await db.treasuryEntry.findUnique({
    where: { id: n.sourceId },
    include: { category: { select: { name: true } }, session: { select: { name: true } } },
  });
  if (!e) return null;
  const rev = revisionId ? await db.treasuryEntryRevision.findUnique({ where: { id: revisionId } }) : null;
  if (revisionId && !rev) return null;
  const trace = n.eventKind === 'CREATED' ? await db.financialCorrection.findUnique({ where: { entryId: e.id } }) : null;
  const action = trace && (trace.action === 'ADD' || trace.action === 'REDO') ? trace.action : null;
  return {
    ...common,
    scope: 'BANK',
    typeLabel: e.kind === 'INCOME' ? 'Recette de la banque' : 'Dépense de la banque',
    subject: e.category?.name ?? '—',
    amount: (rev ? (rev.newAmount ?? rev.previousAmount) : e.amount).toFixed(0),
    previousAmount: rev ? rev.previousAmount.toFixed(0) : null,
    responsible: rev ? rev.byName : (trace?.byName ?? e.recordedByName),
    at: rev ? rev.at : (trace?.at ?? e.recordedAt),
    sessionName: e.session?.name ?? null,
    reference: e.id,
    correctionAction: action,
    reason: opts.includeReason ? (rev ? rev.reason : (trace?.reason ?? e.comment)) : null,
  };
}
