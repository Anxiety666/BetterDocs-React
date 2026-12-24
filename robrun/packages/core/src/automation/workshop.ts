import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { bannerImage, DISCORD_BANNERS, iconThumbnail, type DiscordBanner } from '../discord/icon-thumb';
import type { DiscordMessageBody } from '../discord/types';
import type { Customization } from './customize';
import { buildCustomSample, templateVariables } from './customize';
import type { AutomationDef } from './constants';
import { checkTemplate, renderTemplate, TEMPLATE_VARIABLES } from './template';

/**
 * ATELIER DISCORD (13.7) — personnalise, depuis le site, les messages publiés par le bot SANS toucher à son code. Tout est une DONNÉE validée
 * (listes fermées pour les bannières, icônes et liens ; variables sûres pour les textes) et appliquée par les constructeurs existants :
 * l'aperçu du site et l'envoi réel passent par les mêmes fonctions. Jamais de lien libre, de HTML, de mention brute ni de donnée de membre.
 */
export const MAX_WORKSHOP_FIELDS = 5;
export const MAX_WORKSHOP_BUTTONS = 2;
export const SITE_LINKS = [
  { path: '/tableau-de-bord', label: 'Tableau de bord' },
  { path: '/progression', label: 'Progression' },
  { path: '/commandement', label: 'Opérations' },
  { path: '/operations', label: 'Calendrier des opérations' },
  { path: '/classement', label: 'Classement' },
  { path: '/encyclopedie', label: 'Encyclopédie' },
  { path: '/academie', label: 'Académie' },
  { path: '/renseignements', label: 'Renseignements' },
  { path: '/aide', label: 'Aide' },
] as const;
export type SiteLinkPath = (typeof SITE_LINKS)[number]['path'];

export interface WorkshopField {
  name: string;
  value: string;
  inline: boolean;
}
export interface WorkshopButton {
  label: string;
  path: SiteLinkPath;
}
export interface Workshop {
  banner: DiscordBanner | null;
  /** Identifiant d'une icône du catalogue (`/icons/<id>-128.webp`), validé ; le site ne propose que celles du manifeste. */
  thumbnail: string | null;
  fields: WorkshopField[];
  buttons: WorkshopButton[];
  /** Phrase de clôture ajoutée sous la description (le pied de page porte le repère anti-doublon et ne change jamais). */
  closing: string | null;
}
export const EMPTY_WORKSHOP: Workshop = { banner: null, thumbnail: null, fields: [], buttons: [], closing: null };

const ICON_ID = /^[a-z0-9][a-z0-9-]{0,60}$/u;
const KEYS = new Set(['banner', 'thumbnail', 'fields', 'buttons', 'closing']);

export type WorkshopParse = { ok: true; workshop: Workshop } | { ok: false; field: string; reason?: string };

const bad = (field: string, reason?: string): WorkshopParse => ({ ok: false, field, ...(reason ? { reason } : {}) });
const plain = (s: string): string => s.replace(/(?!\n)\p{Cc}|[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, ' ').trim();

function checkText(field: string, text: string): WorkshopParse | null {
  const c = checkTemplate(text);
  if (c.ok) return null;
  return bad(
    field,
    c.reason === 'unknown_variable' ? `Variable inconnue : {${c.detail ?? ''}}` : c.reason === 'secret' ? 'secret' : 'caractères interdits',
  );
}

/** Valide STRICTEMENT un atelier venu de l'extérieur (clés inconnues refusées) ; renvoie la version nettoyée ou le champ fautif. */
export function parseWorkshop(input: unknown): WorkshopParse {
  if (input === null || input === undefined) return { ok: true, workshop: EMPTY_WORKSHOP };
  if (typeof input !== 'object' || Array.isArray(input)) return bad('root');
  const o = input as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!KEYS.has(k)) return bad(k);
  let banner: DiscordBanner | null = null;
  if (o.banner !== undefined && o.banner !== null) {
    if (typeof o.banner !== 'string' || !(DISCORD_BANNERS as readonly string[]).includes(o.banner)) return bad('banner');
    banner = o.banner as DiscordBanner;
  }
  let thumbnail: string | null = null;
  if (o.thumbnail !== undefined && o.thumbnail !== null) {
    if (typeof o.thumbnail !== 'string' || !ICON_ID.test(o.thumbnail)) return bad('thumbnail');
    thumbnail = o.thumbnail;
  }
  const fields: WorkshopField[] = [];
  if (o.fields !== undefined) {
    if (!Array.isArray(o.fields) || o.fields.length > MAX_WORKSHOP_FIELDS) return bad('fields');
    for (const [i, raw] of o.fields.entries()) {
      const f = raw as Record<string, unknown> | null;
      if (!f || typeof f !== 'object' || Object.keys(f).some((k) => !['name', 'value', 'inline'].includes(k))) return bad(`fields.${i}`);
      if (typeof f.name !== 'string' || typeof f.value !== 'string') return bad(`fields.${i}`);
      const name = plain(f.name);
      const value = f.value.replace(/\r/g, '').trim();
      if (name.length < 1 || name.length > 60) return bad(`fields.${i}.name`);
      if (value.length < 1 || value.length > 300) return bad(`fields.${i}.value`);
      const bn = checkText(`fields.${i}.name`, name) ?? checkText(`fields.${i}.value`, value);
      if (bn) return bn;
      fields.push({ name, value, inline: f.inline === true });
    }
  }
  const buttons: WorkshopButton[] = [];
  if (o.buttons !== undefined) {
    if (!Array.isArray(o.buttons) || o.buttons.length > MAX_WORKSHOP_BUTTONS) return bad('buttons');
    for (const [i, raw] of o.buttons.entries()) {
      const b = raw as Record<string, unknown> | null;
      if (!b || typeof b !== 'object' || Object.keys(b).some((k) => !['label', 'path'].includes(k))) return bad(`buttons.${i}`);
      if (typeof b.label !== 'string' || typeof b.path !== 'string') return bad(`buttons.${i}`);
      const label = plain(b.label);
      if (label.length < 1 || label.length > 40 || /[{}<>@]/u.test(label)) return bad(`buttons.${i}.label`);
      if (!SITE_LINKS.some((l) => l.path === b.path)) return bad(`buttons.${i}.path`);
      buttons.push({ label, path: b.path as SiteLinkPath });
    }
  }
  let closing: string | null = null;
  if (o.closing !== undefined && o.closing !== null) {
    if (typeof o.closing !== 'string') return bad('closing');
    const text = o.closing.replace(/\r/g, '').trim();
    if (text.length > 300) return bad('closing');
    if (text) {
      const c = checkText('closing', text);
      if (c) return c;
      closing = text;
    }
  }
  return { ok: true, workshop: { banner, thumbnail, fields, buttons, closing } };
}

export const isWorkshopEmpty = (w: Workshop): boolean =>
  !w.banner && !w.thumbnail && w.fields.length === 0 && w.buttons.length === 0 && !w.closing;

/** Texte : champs et phrase de clôture (variables sûres rendues, mentions neutralisées). Pas appliqué en mode anonymisé. */
export function applyWorkshopText(
  body: DiscordMessageBody,
  w: Workshop,
  def: AutomationDef,
  ctx: { siteName: string; now: Date; count?: number | string | boolean },
): DiscordMessageBody {
  if (w.fields.length === 0 && !w.closing) return body;
  const [first, ...rest] = body.embeds as Record<string, unknown>[];
  const vars = templateVariables(def, ctx.siteName, ctx.now, typeof ctx.count === 'number' ? String(ctx.count) : '');
  const embed: Record<string, unknown> = { ...first };
  const existing = Array.isArray(embed.fields) ? (embed.fields as unknown[]) : [];
  const extra = w.fields.map((f) => ({
    name: renderTemplate(f.name, vars, 256),
    value: renderTemplate(f.value, vars, 1024),
    inline: f.inline,
  }));
  if (extra.length) embed.fields = [...existing, ...extra].slice(0, 25);
  if (w.closing) {
    const d = typeof embed.description === 'string' ? embed.description : '';
    embed.description = [d, renderTemplate(w.closing, vars, 300)].filter(Boolean).join('\n\n').slice(0, 4096);
  }
  return { ...body, embeds: [embed, ...rest] };
}

/** Visuel : bannière, vignette (https seulement, comme partout) et boutons de lien vers des pages du site (liste fermée). */
export function applyWorkshopVisuals(body: DiscordMessageBody, w: Workshop, siteUrl: string | undefined): DiscordMessageBody {
  if (!siteUrl || !/^https?:\/\//.test(siteUrl)) return body;
  const [first, ...rest] = body.embeds as Record<string, unknown>[];
  if (!first) return body;
  const embed: Record<string, unknown> = { ...first };
  if (w.banner) {
    const image = bannerImage(siteUrl, w.banner);
    if (image) embed.image = image;
  }
  if (w.thumbnail) {
    const thumb = iconThumbnail(siteUrl, w.thumbnail);
    if (thumb) embed.thumbnail = thumb;
  }
  const out: DiscordMessageBody = { ...body, embeds: [embed, ...rest] };
  if (w.buttons.length) {
    const base = siteUrl.replace(/\/+$/, '');
    const existing = (body.components?.[0] as { components?: unknown[] } | undefined)?.components ?? [];
    const added = w.buttons
      .map((b) => ({ type: 2, style: 5, label: b.label.slice(0, 80), url: `${base}${b.path}` }))
      .filter((b) => b.url.length <= 512);
    const merged = [...existing, ...added].slice(0, 5);
    if (merged.length) out.components = [{ type: 1, components: merged }] as DiscordMessageBody['components'];
  }
  return out;
}

export interface WorkshopIssue {
  level: 'error' | 'warning';
  message: string;
}

/** Limites de Discord (6000 caractères d'embed, 25 champs, titre 256, description 4096) : vérifiées avant l'enregistrement et à l'aperçu. */
export function checkDiscordLimits(body: DiscordMessageBody): WorkshopIssue[] {
  const out: WorkshopIssue[] = [];
  const e = (body.embeds[0] ?? {}) as {
    title?: string;
    description?: string;
    fields?: { name: string; value: string }[];
    footer?: { text: string };
  };
  const total =
    (e.title?.length ?? 0) +
    (e.description?.length ?? 0) +
    (e.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0) +
    (e.footer?.text.length ?? 0);
  if (total > 6000) out.push({ level: 'error', message: `Message trop long pour Discord : ${total} caractères sur 6000.` });
  else if (total > 5000) out.push({ level: 'warning', message: `Message proche de la limite de Discord : ${total} caractères sur 6000.` });
  if ((e.fields?.length ?? 0) > 25) out.push({ level: 'error', message: 'Plus de 25 champs : Discord refuserait le message.' });
  if ((e.description?.length ?? 0) > 4096) out.push({ level: 'error', message: 'Description de plus de 4096 caractères.' });
  return out;
}

/** Variables utilisées dans l'atelier (pour l'aide à la saisie). */
export function workshopVariables(w: Workshop): string[] {
  const texts = [w.closing ?? '', ...w.fields.flatMap((f) => [f.name, f.value])];
  const found = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\{([a-zA-Z_]+)\}/g)) if (m[1] && m[1] in TEMPLATE_VARIABLES) found.add(m[1]);
  return [...found];
}

/**
 * Aperçu IMMÉDIAT : le message est construit par les VRAIS constructeurs (échantillon fictif → personnalisation → atelier), exactement comme
 * l'envoi réel, mais avec des valeurs fictives et aucune mention.
 */
export function buildWorkshopPreview(
  def: AutomationDef,
  custom: Customization,
  w: Workshop,
  ctx: { siteName: string; siteUrl: string | undefined; now: Date },
): { body: DiscordMessageBody; issues: WorkshopIssue[] } {
  const base = buildCustomSample(def, ctx.siteName, custom, ctx.now);
  const withText =
    custom.delivery === 'anonymous' ? base : applyWorkshopText(base, w, def, { siteName: ctx.siteName, now: ctx.now, count: 3 });
  const body = custom.delivery === 'anonymous' ? withText : applyWorkshopVisuals(withText, w, ctx.siteUrl);
  const issues = checkDiscordLimits(body);
  if (custom.delivery === 'anonymous' && !isWorkshopEmpty(w))
    issues.push({
      level: 'warning',
      message: 'Mode anonymisé : l’atelier n’est pas appliqué (aucune donnée ni décoration supplémentaire).',
    });
  if (!ctx.siteUrl?.startsWith('https://'))
    if (w.banner || w.thumbnail)
      issues.push({
        level: 'warning',
        message: 'Bannière et vignette ne s’affichent sur Discord que si l’adresse publique du site est en https.',
      });
  return { body, issues };
}

// ------------------------------------------------------------------------------------------------------------ modèles enregistrables

export interface WorkshopTemplateView {
  id: string;
  name: string;
  workshop: Workshop;
  createdAt: Date;
}

export async function listWorkshopTemplates(db: PrismaClient): Promise<WorkshopTemplateView[]> {
  const rows = await db.automationWorkshopTemplate.findMany({ orderBy: { name: 'asc' }, take: 100 });
  return rows.flatMap((r) => {
    const p = parseWorkshop(r.workshop);
    return p.ok ? [{ id: r.id, name: r.name, workshop: p.workshop, createdAt: r.createdAt }] : [];
  });
}

interface Actor {
  discordId: string;
  username: string;
  ip?: string | null;
}

export async function saveWorkshopTemplate(
  prisma: PrismaClient,
  actor: Actor,
  nameInput: string,
  input: unknown,
): Promise<{ ok: true; id: string } | { ok: false; code: 'invalid_name' | 'invalid' | 'exists' | 'limit'; field?: string }> {
  const name = plain(nameInput);
  if (name.length < 1 || name.length > 60) return { ok: false, code: 'invalid_name' };
  const p = parseWorkshop(input);
  if (!p.ok) return { ok: false, code: 'invalid', field: p.field };
  if ((await prisma.automationWorkshopTemplate.count()) >= 100) return { ok: false, code: 'limit' };
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.automationWorkshopTemplate.create({ data: { name, workshop: p.workshop as never, createdBy: actor.discordId } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'automation.workshop_template_saved',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        targetType: 'automation_template',
        targetId: row.id,
        details: {},
        ip: actor.ip ?? null,
      });
      return { ok: true as const, id: row.id };
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return { ok: false, code: 'exists' };
    throw e;
  }
}

export async function deleteWorkshopTemplate(prisma: PrismaClient, actor: Actor, id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const r = await tx.automationWorkshopTemplate.deleteMany({ where: { id } });
    if (r.count === 0) return false;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.workshop_template_deleted',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation_template',
      targetId: id,
      details: {},
      ip: actor.ip ?? null,
    });
    return true;
  });
}
