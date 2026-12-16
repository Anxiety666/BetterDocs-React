import type { Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { cleanText, hasForbiddenChars } from '../text';
import { MIN_ACCENT_CONTRAST, SITE_BACKGROUND, contrastRatio, isHexColor } from './contrast';
import { checkLogo, type LogoMime } from './logo';

export const SETTINGS_LIMITS = {
  displayName: 40,
  welcomeMessage: 500,
  serverDescription: 1000,
  platformName: 40,
  botName: 40,
  assistantName: 40,
  tagline: 120,
  footerText: 100,
  mascotName: 40,
  url: 200,
} as const;
export const DEFAULT_SETTINGS = {
  displayName: 'ROB RUN',
  primaryColor: '#c0392b',
  welcomeMessage: '',
  serverDescription: '',
  platformName: 'EL ZOBIUM',
  botName: 'El Zobbot',
  assistantName: 'ZOBIUM INTELLIGENCE',
  tagline: '',
  footerText: 'EL ZOBIUM · argent virtuel du jeu',
  secondaryColor: '#ef7d3c',
  mascotName: '',
  communityUrl: '',
  helpUrl: '',
} as const;

export interface SiteSettingsDto {
  displayName: string;
  primaryColor: string;
  welcomeMessage: string;
  serverDescription: string;
  platformName: string;
  botName: string;
  assistantName: string;
  tagline: string;
  footerText: string;
  secondaryColor: string;
  mascotName: string;
  communityUrl: string;
  helpUrl: string;
  hasLogo: boolean;
  logoVersion: number;
  version: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** Réglages visibles de tous, y compris avant connexion : uniquement l'identité visuelle. */
export interface PublicSettingsDto {
  displayName: string;
  primaryColor: string;
  hasLogo: boolean;
  logoVersion: number;
}

const NO_LOGO_DATA = {
  id: true,
  displayName: true,
  primaryColor: true,
  welcomeMessage: true,
  serverDescription: true,
  platformName: true,
  botName: true,
  assistantName: true,
  tagline: true,
  footerText: true,
  secondaryColor: true,
  mascotName: true,
  communityUrl: true,
  helpUrl: true,
  logoMime: true,
  logoVersion: true,
  version: true,
  updatedBy: true,
  updatedAt: true,
} as const;
type Row = Prisma.SiteSettingsGetPayload<{ select: typeof NO_LOGO_DATA }>;

function toDto(row: Row | null): SiteSettingsDto {
  if (!row) return { ...DEFAULT_SETTINGS, hasLogo: false, logoVersion: 0, version: 1, updatedBy: null, updatedAt: null };
  return {
    displayName: row.displayName,
    primaryColor: row.primaryColor,
    welcomeMessage: row.welcomeMessage,
    serverDescription: row.serverDescription,
    platformName: row.platformName,
    botName: row.botName,
    assistantName: row.assistantName,
    tagline: row.tagline,
    footerText: row.footerText,
    secondaryColor: row.secondaryColor,
    mascotName: row.mascotName,
    communityUrl: row.communityUrl,
    helpUrl: row.helpUrl,
    hasLogo: row.logoMime !== null,
    logoVersion: row.logoVersion,
    version: row.version,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Lecture des réglages ; si la ligne n'existe pas (base vierge), les valeurs d'origine sont renvoyées. Ne lève jamais pour cette raison. */
export async function getSiteSettings(prisma: PrismaClient): Promise<SiteSettingsDto> {
  return toDto(await prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { ...NO_LOGO_DATA } }));
}

export async function getPublicSettings(prisma: PrismaClient): Promise<PublicSettingsDto> {
  const s = await getSiteSettings(prisma);
  return { displayName: s.displayName, primaryColor: s.primaryColor, hasLogo: s.hasLogo, logoVersion: s.logoVersion };
}

export async function getSiteLogo(prisma: PrismaClient): Promise<{ data: Uint8Array; mime: LogoMime; version: number } | null> {
  const row = await prisma.siteSettings.findUnique({
    where: { id: 'site' },
    select: { logoData: true, logoMime: true, logoVersion: true },
  });
  if (!row?.logoData || !row.logoMime) return null;
  return { data: row.logoData, mime: row.logoMime as LogoMime, version: row.logoVersion };
}

export interface SettingsPatch {
  displayName?: string;
  primaryColor?: string;
  welcomeMessage?: string;
  serverDescription?: string;
  platformName?: string;
  botName?: string;
  assistantName?: string;
  tagline?: string;
  footerText?: string;
  secondaryColor?: string;
  mascotName?: string;
  communityUrl?: string;
  helpUrl?: string;
}
export interface SettingsIssue {
  field: string;
  message: string;
}

export function validateSettingsPatch(input: SettingsPatch): { ok: true; value: SettingsPatch } | { ok: false; issues: SettingsIssue[] } {
  const issues: SettingsIssue[] = [];
  const value: SettingsPatch = {};
  if (input.displayName !== undefined) {
    const v = cleanText(input.displayName);
    if (hasForbiddenChars(input.displayName) || v.length < 1 || v.length > SETTINGS_LIMITS.displayName)
      issues.push({
        field: 'displayName',
        message: `Le nom doit comporter 1 à ${SETTINGS_LIMITS.displayName} caractères (sans caractères de contrôle).`,
      });
    else value.displayName = v;
  }
  if (input.primaryColor !== undefined) {
    if (!isHexColor(input.primaryColor)) issues.push({ field: 'primaryColor', message: 'La couleur doit être au format #rrggbb.' });
    else if (contrastRatio(input.primaryColor, SITE_BACKGROUND) < MIN_ACCENT_CONTRAST)
      issues.push({
        field: 'primaryColor',
        message: `Couleur trop sombre : contraste insuffisant avec le fond (minimum ${MIN_ACCENT_CONTRAST}:1).`,
      });
    else value.primaryColor = input.primaryColor.toLowerCase();
  }
  if (input.welcomeMessage !== undefined) {
    const v = cleanText(input.welcomeMessage, { multiline: true });
    if ([...v].length > SETTINGS_LIMITS.welcomeMessage)
      issues.push({ field: 'welcomeMessage', message: `Au plus ${SETTINGS_LIMITS.welcomeMessage} caractères.` });
    else value.welcomeMessage = v;
  }
  if (input.serverDescription !== undefined) {
    const v = cleanText(input.serverDescription, { multiline: true });
    if ([...v].length > SETTINGS_LIMITS.serverDescription)
      issues.push({ field: 'serverDescription', message: `Au plus ${SETTINGS_LIMITS.serverDescription} caractères.` });
    else value.serverDescription = v;
  }
  const shortText = (
    key: 'platformName' | 'botName' | 'assistantName' | 'tagline' | 'footerText' | 'mascotName',
    label: string,
    min: number,
  ) => {
    const raw = input[key];
    if (raw === undefined) return;
    const v = cleanText(raw);
    if (hasForbiddenChars(raw) || [...v].length < min || [...v].length > SETTINGS_LIMITS[key])
      issues.push({
        field: key,
        message: `${label} : ${min === 0 ? 'au plus' : `${min} à`} ${SETTINGS_LIMITS[key]} caractères (sans caractères de contrôle).`,
      });
    else value[key] = v;
  };
  shortText('platformName', 'Nom de la plateforme', 1);
  shortText('botName', 'Nom du bot', 1);
  shortText('assistantName', "Nom de l'assistant", 1);
  shortText('tagline', 'Slogan', 0);
  shortText('footerText', 'Pied de page des messages Discord', 1);
  shortText('mascotName', 'Nom de la mascotte', 0);
  if (input.secondaryColor !== undefined) {
    if (!isHexColor(input.secondaryColor)) issues.push({ field: 'secondaryColor', message: 'La couleur doit être au format #rrggbb.' });
    else value.secondaryColor = input.secondaryColor.toLowerCase();
  }
  for (const key of ['communityUrl', 'helpUrl'] as const) {
    const raw = input[key];
    if (raw === undefined) continue;
    const v = raw.trim();
    if (v === '') value[key] = '';
    else if (v.length > SETTINGS_LIMITS.url || hasForbiddenChars(v) || !isHttpsUrl(v))
      issues.push({ field: key, message: "Adresse https complète attendue (200 caractères au plus, sans identifiants dans l'adresse)." });
    else value[key] = v;
  }
  return issues.length ? { ok: false, issues } : { ok: true, value };
}

/** Adresse https sans identifiants ni espaces (liens de marque affichés aux membres : jamais javascript:, data:, http). */
export function isHttpsUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.username === '' && u.password === '' && u.hostname.includes('.');
  } catch {
    return false;
  }
}

export interface SettingsActor {
  discordId: string;
  username: string;
  ip?: string | null;
}

export type SettingsResult =
  | { ok: true; settings: SiteSettingsDto }
  | { ok: false; code: 'conflict'; current: SiteSettingsDto }
  | { ok: false; code: 'invalid_logo'; message: string };

async function ensureRow(tx: Prisma.TransactionClient): Promise<void> {
  await tx.siteSettings.upsert({ where: { id: 'site' }, create: { id: 'site' }, update: {} });
}

/**
 * Modifie les réglages d'affichage. Concurrence optimiste : `expectedVersion` doit être la version lue par l'éditeur ; si quelqu'un
 * a modifié entre-temps, rien n'est écrit et le conflit est signalé avec l'état courant (aucune modification perdue en silence).
 */
export async function updateSiteSettings(
  prisma: PrismaClient,
  actor: SettingsActor,
  expectedVersion: number,
  patch: SettingsPatch,
): Promise<SettingsResult> {
  return prisma.$transaction(async (tx) => {
    await ensureRow(tx);
    const before = await tx.siteSettings.findUniqueOrThrow({ where: { id: 'site' }, select: { ...NO_LOGO_DATA } });
    const { count } = await tx.siteSettings.updateMany({
      where: { id: 'site', version: expectedVersion },
      data: { ...patch, version: { increment: 1 }, updatedBy: actor.username.slice(0, 100) },
    });
    if (count === 0) return { ok: false as const, code: 'conflict' as const, current: toDto(before) };
    const changed: Record<string, unknown> = {};
    for (const key of Object.keys(patch) as (keyof SettingsPatch)[]) {
      if (patch[key] !== before[key]) changed[key] = key === 'primaryColor' ? { from: before.primaryColor, to: patch.primaryColor } : true;
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'settings.updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'settings',
      targetId: 'site',
      details: { changed } as Prisma.InputJsonValue,
      ip: actor.ip ?? null,
    });
    return {
      ok: true as const,
      settings: toDto(await tx.siteSettings.findUniqueOrThrow({ where: { id: 'site' }, select: { ...NO_LOGO_DATA } })),
    };
  });
}

/** Remplace le logo (`bytes` = null : suppression). Mêmes règles de concurrence que les autres réglages. */
export async function setSiteLogo(
  prisma: PrismaClient,
  actor: SettingsActor,
  expectedVersion: number,
  bytes: Uint8Array | null,
): Promise<SettingsResult> {
  let data: { logoData: Uint8Array<ArrayBuffer> | null; logoMime: string | null } = { logoData: null, logoMime: null };
  let dims: string | undefined;
  if (bytes) {
    const check = checkLogo(bytes);
    if (!check.ok) return { ok: false, code: 'invalid_logo', message: check.message };
    data = { logoData: Uint8Array.from(bytes), logoMime: check.mime };
    dims = `${check.width}x${check.height}`;
  }
  return prisma.$transaction(async (tx) => {
    await ensureRow(tx);
    const before = await tx.siteSettings.findUniqueOrThrow({ where: { id: 'site' }, select: { ...NO_LOGO_DATA } });
    const { count } = await tx.siteSettings.updateMany({
      where: { id: 'site', version: expectedVersion },
      data: { ...data, logoVersion: { increment: 1 }, version: { increment: 1 }, updatedBy: actor.username.slice(0, 100) },
    });
    if (count === 0) return { ok: false as const, code: 'conflict' as const, current: toDto(before) };
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: bytes ? 'settings.logo_set' : 'settings.logo_removed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'settings',
      targetId: 'site',
      details: bytes ? { mime: data.logoMime, bytes: bytes.length, size: dims ?? null } : {},
      ip: actor.ip ?? null,
    });
    return {
      ok: true as const,
      settings: toDto(await tx.siteSettings.findUniqueOrThrow({ where: { id: 'site' }, select: { ...NO_LOGO_DATA } })),
    };
  });
}
