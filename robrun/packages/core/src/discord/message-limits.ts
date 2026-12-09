import { createHash } from 'node:crypto';

/**
 * Limites de l'API Discord « Create Message » (https://docs.discord.com/developers/resources/message#create-message et
 * https://docs.discord.com/developers/resources/message#embed-object-embed-limits). Dépassement = HTTP 400 / code 50035.
 */
export const DISCORD_LIMITS = {
  nonce: 25,
  content: 2000,
  embeds: 10,
  embedTotal: 6000,
  title: 256,
  description: 4096,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  footerText: 2048,
  authorName: 256,
  mentionRoles: 100,
  mentionUsers: 100,
} as const;

/**
 * Nonce accepté par Discord (25 caractères maximum). Un nonce court est conservé tel quel (compatibilité : les nonces déjà
 * enregistrés en base et les messages déjà publiés avec eux restent reconnus). Un nonce plus long (anciens nonces de 32
 * caractères) est réduit de façon DÉTERMINISTE : même entrée = même sortie, donc la protection contre les doublons d'une
 * relance est inchangée.
 */
export function discordNonce(raw: string): string {
  if (raw.length <= DISCORD_LIMITS.nonce) return raw;
  return createHash('sha256').update(raw).digest('base64url').slice(0, 24);
}

const clip = (text: unknown, max: number): string | undefined => {
  if (typeof text !== 'string') return undefined;
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Nombre de caractères comptés par Discord pour un embed (titre, description, champs, pied, auteur). */
function embedSize(e: Obj): number {
  let n = 0;
  const add = (v: unknown) => (n += typeof v === 'string' ? Array.from(v).length : 0);
  add(e.title);
  add(e.description);
  if (isObj(e.footer)) add(e.footer.text);
  if (isObj(e.author)) add(e.author.name);
  if (Array.isArray(e.fields)) {
    for (const f of e.fields) {
      if (!isObj(f)) continue;
      add(f.name);
      add(f.value);
    }
  }
  return n;
}

/**
 * Dernier rempart avant l'envoi : borne le message aux limites de Discord (texte coupé avec « … », champs et embeds en excès
 * retirés, mentions plafonnées). Les constructeurs de messages respectent déjà ces limites ; ceci évite qu'un contenu
 * exceptionnellement long (texte personnalisé, nom de salon…) ne fasse échouer tout l'envoi avec une erreur 50035.
 */
export function fitMessageBody<T extends { content?: string; embeds: unknown[]; allowed_mentions: { roles: string[]; users?: string[] } }>(
  body: T,
): T {
  const L = DISCORD_LIMITS;
  const content = clip(body.content, L.content);
  const embeds: unknown[] = body.embeds.slice(0, L.embeds).map((raw) => {
    if (!isObj(raw)) return raw;
    const e: Obj = { ...raw };
    if ('title' in e) e.title = clip(e.title, L.title);
    if ('description' in e) e.description = clip(e.description, L.description);
    if (isObj(e.footer)) e.footer = { ...e.footer, text: clip(e.footer.text, L.footerText) ?? '' };
    if (isObj(e.author)) e.author = { ...e.author, name: clip(e.author.name, L.authorName) ?? '' };
    if (Array.isArray(e.fields)) {
      e.fields = e.fields
        .slice(0, L.fields)
        .filter(isObj)
        .map((f) => ({ ...f, name: clip(f.name, L.fieldName) ?? '​', value: clip(f.value, L.fieldValue) ?? '​' }));
    }
    return e;
  });
  // Total de 6000 caractères pour l'ensemble des embeds : on retire d'abord les derniers champs, puis on rogne les descriptions,
  // enfin on abandonne les derniers embeds (dernier recours, jamais atteint par les messages normaux).
  const sizeOf = () => embeds.reduce<number>((sum, e) => sum + (isObj(e) ? embedSize(e) : 0), 0);
  while (sizeOf() > L.embedTotal && embeds.length > 0) {
    const last = embeds[embeds.length - 1];
    if (!isObj(last)) {
      embeds.pop();
    } else if (Array.isArray(last.fields) && last.fields.length > 0) {
      last.fields = last.fields.slice(0, -1);
    } else if (typeof last.description === 'string' && last.description.length > 1) {
      const over = sizeOf() - L.embedTotal;
      const chars = Array.from(last.description);
      last.description = `${chars.slice(0, Math.max(0, chars.length - over - 1)).join('')}…`;
      if (sizeOf() > L.embedTotal) delete last.description;
    } else {
      embeds.pop();
    }
  }
  const mentions = {
    ...body.allowed_mentions,
    roles: body.allowed_mentions.roles.slice(0, L.mentionRoles),
    ...(body.allowed_mentions.users ? { users: body.allowed_mentions.users.slice(0, L.mentionUsers) } : {}),
  };
  return { ...body, ...(content !== undefined ? { content } : {}), embeds, allowed_mentions: mentions };
}
