import { CLAN_TIMEZONE, zonedParts } from '../contributions/period';
import type { DiscordMessageBody } from '../discord/types';
import type { Delivery } from './config';
import type { AutomationDef } from './constants';
import { AUTOMATION_COLORS, buildSampleMessage, clip } from './message';
import { nextOccurrence, parseTime, type ScheduleParams } from './schedule';
import type { ScheduleKind } from './constants';
import { renderTemplate, type TemplateVariable } from './template';

/** Réglages de personnalisation d'un message (tous facultatifs : valeurs vides = message d'origine). */
export interface Customization {
  title: string | null;
  body: string | null;
  color: number | null;
  mentionRoleIds: readonly string[];
  delivery: Delivery;
}

const NEUTRAL_TEXT =
  'Une information est disponible pour cette automatisation. Le détail n’est pas publié dans ce salon : consultez le site.';

export function templateVariables(
  def: AutomationDef,
  siteName: string,
  now: Date,
  count: string,
): Partial<Record<TemplateVariable, string>> {
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: CLAN_TIMEZONE, dateStyle: 'full' }).format(now);
  const heure = new Intl.DateTimeFormat('fr-FR', { timeZone: CLAN_TIMEZONE, hour: '2-digit', minute: '2-digit' }).format(now);
  return { site: siteName, automatisation: def.label, date, heure, nombre: count };
}

/** Icône unique par famille d'automatisation (alignée sur `KIND_ICON` du bot). */
const GROUP_ICON: Record<AutomationDef['group'], string> = {
  finance: '💰',
  members: '👥',
  events: '⚔️',
  game: '🌐',
  tech: '🛠️',
};

/**
 * Applique la personnalisation. Les variables sont une liste fermée (jamais de donnée de membre ni de montant) ; le texte libre est neutralisé
 * (aucune mention brute). Mode anonyme : AUCUNE donnée du message d'origine (ni champs, ni noms, ni mentions de membres).
 * `mentions: false` (aperçu et test) : aucun rôle n'est notifié.
 */
export function applyCustomization(
  body: DiscordMessageBody,
  def: AutomationDef,
  c: Customization,
  ctx: { siteName: string; now: Date; count?: number | string | boolean },
  opts: { mentions: boolean },
): DiscordMessageBody {
  const [first, ...rest] = body.embeds as Record<string, unknown>[];
  const vars = templateVariables(def, ctx.siteName, ctx.now, typeof ctx.count === 'number' ? String(ctx.count) : '');
  const embed: Record<string, unknown> = { ...first };
  const anonymous = c.delivery === 'anonymous';
  if (anonymous) {
    embed.title = def.label;
    delete embed.fields;
    embed.description = NEUTRAL_TEXT;
  }
  if (c.title) embed.title = clip(renderTemplate(c.title, vars, 100), 256);
  else if (typeof embed.title === 'string' && !/^\p{Extended_Pictographic}/u.test(embed.title))
    // Un seul emoji par famille (finances, membres, opérations, jeu, technique) : on reconnaît le type de message d'un coup d'œil.
    embed.title = clip(`${GROUP_ICON[def.group]} ${embed.title}`, 256);
  if (c.color !== null) embed.color = c.color;
  if (c.body) {
    const intro = renderTemplate(c.body, vars, 800);
    const existing = typeof embed.description === 'string' ? embed.description : '';
    embed.description = clip([intro, existing].filter(Boolean).join('\n\n'), 3000);
  }
  const customRoles = opts.mentions ? [...new Set(c.mentionRoleIds)].slice(0, 5) : [];
  const keptRoles = anonymous || !opts.mentions ? [] : body.allowed_mentions.roles;
  const roles = [...new Set([...customRoles, ...keptRoles])].slice(0, 5);
  const users = anonymous || !opts.mentions ? [] : (body.allowed_mentions.users ?? []);
  const mentions = [...roles.map((id) => `<@&${id}>`), ...users.map((id) => `<@${id}>`)];
  const out: DiscordMessageBody = {
    embeds: [embed, ...rest],
    allowed_mentions: { parse: [], roles, ...(users.length ? { users } : {}) },
  };
  if (mentions.length) out.content = mentions.join(' ');
  if (body.components && !anonymous) out.components = body.components;
  return out;
}

/** Message d'exemple (valeurs fictives) tel qu'il serait publié avec ces réglages ; sans mention réelle. */
export function buildCustomSample(def: AutomationDef, siteName: string, c: Customization, now: Date): DiscordMessageBody {
  return applyCustomization(buildSampleMessage(def, siteName), def, c, { siteName, now, count: 3 }, { mentions: false });
}

export const DEFAULT_CUSTOMIZATION: Customization = { title: null, body: null, color: null, mentionRoleIds: [], delivery: 'full' };
export const DEFAULT_COLOR = AUTOMATION_COLORS.brand;

// ------------------------------------------------------------------------------------------------------------ jours et horaires

/** Minutes depuis minuit (heure de Paris) d'un instant. */
function parisMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: CLAN_TIMEZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/**
 * L'occurrence est-elle autorisée par les jours (1 = lundi … 7 = dimanche) et la plage horaire (heure de Paris, plage qui passe minuit permise) ?
 * Aucune restriction configurée = toujours autorisée.
 */
export function occurrenceAllowed(
  cfg: { days: readonly number[]; windowStart: string | null; windowEnd: string | null },
  at: Date,
): boolean {
  if (cfg.days.length > 0) {
    const wd = zonedParts(at, CLAN_TIMEZONE).weekday || 7;
    if (!cfg.days.includes(wd)) return false;
  }
  const start = parseTime(cfg.windowStart);
  const end = parseTime(cfg.windowEnd);
  if (start !== null && end !== null) {
    const m = parisMinutes(at);
    return start <= end ? m >= start && m <= end : m >= start || m <= end;
  }
  return true;
}

/** Prochaine occurrence qui respecte aussi les jours et la plage horaire (recherche bornée). */
export function nextAllowedOccurrence(
  kind: ScheduleKind,
  cfg: { params: ScheduleParams; days: readonly number[]; windowStart: string | null; windowEnd: string | null },
  now: Date,
): Date | null {
  let from = now;
  for (let i = 0; i < 2000; i++) {
    const at = nextOccurrence(kind, cfg.params, from);
    if (!at) return null;
    if (occurrenceAllowed(cfg, at)) return at;
    from = at;
  }
  return null;
}
