import type { DiscordMessageBody } from '../discord/types';
import { DEFAULT_SETTINGS, type SiteSettingsDto } from '../settings/service';

/**
 * Paramètres de marque (phase 13.1). Les noms actuels sont PROVISOIRES : ce module permet de les changer depuis
 * l'administration sans toucher au code. Les paramètres techniques sensibles (jeton, identifiants de serveur, clés,
 * administrateurs principaux) restent dans l'environnement et ne passent jamais par ici.
 */
export interface Brand {
  platformName: string;
  botName: string;
  assistantName: string;
  tagline: string;
  footerText: string;
  mascotName: string;
  communityUrl: string;
  helpUrl: string;
}

type BrandSource = Pick<
  SiteSettingsDto,
  'platformName' | 'botName' | 'assistantName' | 'tagline' | 'footerText' | 'mascotName' | 'communityUrl' | 'helpUrl'
>;

export function brandFromSettings(s: BrandSource): Brand {
  return {
    platformName: s.platformName,
    botName: s.botName,
    assistantName: s.assistantName,
    tagline: s.tagline,
    footerText: s.footerText,
    mascotName: s.mascotName,
    communityUrl: s.communityUrl,
    helpUrl: s.helpUrl,
  };
}

/** Valeurs d'origine : elles servent aussi de motifs à remplacer dans les textes construits par le code. */
export const DEFAULT_BRAND: Brand = brandFromSettings(DEFAULT_SETTINGS);

export function isDefaultBrand(b: Brand): boolean {
  return (
    b.platformName === DEFAULT_BRAND.platformName &&
    b.botName === DEFAULT_BRAND.botName &&
    b.assistantName === DEFAULT_BRAND.assistantName &&
    b.footerText === DEFAULT_BRAND.footerText
  );
}

/**
 * Remplace les noms d'origine par ceux de la marque. Les motifs les plus longs passent en premier (le pied de page
 * contient « EL ZOBIUM »). Sans changement de marque, la chaîne est rendue telle quelle.
 */
export function rebrandText(text: string, brand: Brand): string {
  if (isDefaultBrand(brand)) return text;
  const pairs: [string, string][] = [
    [DEFAULT_BRAND.footerText, brand.footerText],
    [DEFAULT_BRAND.assistantName, brand.assistantName],
    [DEFAULT_BRAND.botName, brand.botName],
    [DEFAULT_BRAND.platformName, brand.platformName],
  ];
  let out = text;
  for (const [from, to] of pairs) {
    if (from && out.includes(from)) out = out.split(from).join(to);
  }
  return out;
}

function mapStr(v: unknown, brand: Brand): unknown {
  return typeof v === 'string' ? rebrandText(v, brand) : v;
}

/** Applique la marque aux textes visibles d'un message (contenu, embeds) ; renvoie le même objet si rien ne change. */
export function rebrandMessageBody<T extends DiscordMessageBody>(body: T, brand: Brand): T {
  return rebrandPayload(body, brand);
}

/** Même opération pour une réponse d'interaction (embeds facultatifs). */
export function rebrandPayload<T extends { content?: string; embeds?: unknown[] }>(body: T, brand: Brand): T {
  if (isDefaultBrand(brand) || !body || typeof body !== 'object') return body;
  const embeds = (body.embeds ?? []).map((raw) => {
    if (typeof raw !== 'object' || raw === null) return raw;
    const e = { ...(raw as Record<string, unknown>) };
    if ('title' in e) e.title = mapStr(e.title, brand);
    if ('description' in e) e.description = mapStr(e.description, brand);
    if (typeof e.footer === 'object' && e.footer !== null) {
      const f = e.footer as Record<string, unknown>;
      e.footer = { ...f, text: mapStr(f.text, brand) };
    }
    if (typeof e.author === 'object' && e.author !== null) {
      const a = e.author as Record<string, unknown>;
      e.author = { ...a, name: mapStr(a.name, brand) };
    }
    if (Array.isArray(e.fields)) {
      e.fields = e.fields.map((fl: unknown) =>
        typeof fl === 'object' && fl !== null
          ? {
              ...(fl as Record<string, unknown>),
              name: mapStr((fl as Record<string, unknown>).name, brand),
              value: mapStr((fl as Record<string, unknown>).value, brand),
            }
          : fl,
      );
    }
    return e;
  });
  const out: T = { ...body };
  if (body.embeds) out.embeds = embeds;
  if (typeof body.content === 'string') out.content = rebrandText(body.content, brand);
  return out;
}

/** Cache de la marque lu en base : lecture synchrone (valeur courante ou d'origine), rafraîchie en arrière-plan. */
export function createBrandCache(
  load: () => Promise<Brand>,
  opts: { ttlMs?: number; now?: () => number } = {},
): { get: () => Brand; refresh: () => Promise<void> } {
  const ttl = opts.ttlMs ?? 60_000;
  const now = opts.now ?? Date.now;
  let current: Brand = DEFAULT_BRAND;
  let loadedAt = Number.NEGATIVE_INFINITY;
  let inflight: Promise<void> | null = null;
  const refresh = (): Promise<void> => {
    inflight ??= load()
      .then((b) => {
        current = b;
      })
      .catch(() => undefined) // base injoignable : on garde la dernière marque connue
      .finally(() => {
        loadedAt = now();
        inflight = null;
      });
    return inflight;
  };
  return {
    get: () => {
      if (now() - loadedAt >= ttl) void refresh();
      return current;
    },
    refresh,
  };
}
export * from './discord-migration';
