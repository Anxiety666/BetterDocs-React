import { isSnowflake } from './snowflake';
import type {
  DiscordAttachmentData,
  DiscordEmbedData,
  DiscordGuildChannel,
  DiscordManagedChannel,
  DiscordMessageData,
  DiscordPollData,
} from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 4096): string | null => (typeof v === 'string' ? v.slice(0, max) : null);

/** Hôtes d'images/fichiers de Discord : les seules URL que le navigateur de l'administrateur peut être amené à charger. */
const MEDIA_HOSTS = new Set(['cdn.discordapp.com', 'media.discordapp.net', 'images-ext-1.discordapp.net', 'images-ext-2.discordapp.net']);

/** URL https d'un hôte média de Discord, sinon null (aucun hôte tiers n'est jamais chargé). */
export function discordMediaUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2048) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && MEDIA_HOSTS.has(u.hostname) && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/** URL de lien simple (https) pour un lien d'embed : affichée comme texte, jamais chargée. */
function linkUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2048) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Lien vers le message original dans Discord. */
export function jumpUrl(guildId: string, channelId: string, messageId?: string): string {
  return `https://discord.com/channels/${guildId}/${channelId}${messageId ? `/${messageId}` : ''}`;
}

function parseEmbed(raw: unknown): DiscordEmbedData | null {
  if (!isObj(raw)) return null;
  const media = (v: unknown) => (isObj(v) ? discordMediaUrl(v.url ?? v.proxy_url) : null);
  const fields = Array.isArray(raw.fields)
    ? raw.fields
        .filter(isObj)
        .slice(0, 25)
        .map((f) => ({ name: str(f.name, 256) ?? '', value: str(f.value, 1024) ?? '', inline: f.inline === true }))
    : [];
  return {
    title: str(raw.title, 256),
    description: str(raw.description, 4096),
    url: linkUrl(raw.url),
    color: typeof raw.color === 'number' ? raw.color : null,
    authorName: isObj(raw.author) ? str(raw.author.name, 256) : null,
    footerText: isObj(raw.footer) ? str(raw.footer.text, 2048) : null,
    imageUrl: media(raw.image),
    thumbnailUrl: media(raw.thumbnail),
    fields,
  };
}

function parseAttachment(raw: unknown): DiscordAttachmentData | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.filename !== 'string') return null;
  return {
    id: raw.id.slice(0, 40),
    filename: raw.filename.slice(0, 200),
    url: discordMediaUrl(raw.url),
    contentType: str(raw.content_type, 100),
    size: typeof raw.size === 'number' ? raw.size : 0,
    width: typeof raw.width === 'number' ? raw.width : null,
    height: typeof raw.height === 'number' ? raw.height : null,
  };
}

function authorOf(raw: unknown): DiscordMessageData['author'] | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !isSnowflake(raw.id)) return null;
  const username = typeof raw.username === 'string' ? raw.username.slice(0, 80) : 'inconnu';
  return {
    id: raw.id,
    username,
    displayName: typeof raw.global_name === 'string' && raw.global_name ? raw.global_name.slice(0, 80) : username,
    avatar: typeof raw.avatar === 'string' ? raw.avatar : null,
    bot: raw.bot === true,
  };
}

/** Valide et réduit un message de l'API ; `null` si la forme est inexploitable (ignoré plutôt que de planter l'écran). */
export function parseDiscordMessage(raw: unknown, depth = 0): DiscordMessageData | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !isSnowflake(raw.id)) return null;
  const channelId = typeof raw.channel_id === 'string' && isSnowflake(raw.channel_id) ? raw.channel_id : null;
  const author = authorOf(raw.author);
  if (!channelId || !author || typeof raw.timestamp !== 'string') return null;
  const ref =
    isObj(raw.message_reference) && typeof raw.message_reference.message_id === 'string' ? raw.message_reference.message_id : null;
  let replyTo: DiscordMessageData['replyTo'] = null;
  if (depth === 0 && isObj(raw.referenced_message)) {
    const r = parseDiscordMessage(raw.referenced_message, 1);
    if (r) replyTo = { id: r.id, authorName: r.author.displayName, content: r.content.slice(0, 200) };
  }
  return {
    id: raw.id,
    channelId,
    type: typeof raw.type === 'number' ? raw.type : 0,
    content: typeof raw.content === 'string' ? raw.content.slice(0, 4000) : '',
    timestamp: raw.timestamp,
    editedTimestamp: typeof raw.edited_timestamp === 'string' ? raw.edited_timestamp : null,
    pinned: raw.pinned === true,
    author,
    attachments: (Array.isArray(raw.attachments) ? raw.attachments : [])
      .slice(0, 20)
      .map(parseAttachment)
      .filter((a): a is DiscordAttachmentData => a !== null),
    embeds: (Array.isArray(raw.embeds) ? raw.embeds : [])
      .slice(0, 10)
      .map(parseEmbed)
      .filter((e): e is DiscordEmbedData => e !== null),
    reactions: (Array.isArray(raw.reactions) ? raw.reactions : []).slice(0, 30).flatMap((r) => {
      if (!isObj(r) || !isObj(r.emoji)) return [];
      const name = typeof r.emoji.name === 'string' ? r.emoji.name.slice(0, 40) : '?';
      const id = typeof r.emoji.id === 'string' && isSnowflake(r.emoji.id) ? r.emoji.id : null;
      return [{ name, emojiId: id, animated: r.emoji.animated === true, count: typeof r.count === 'number' ? r.count : 0 }];
    }),
    replyToId: ref && isSnowflake(ref) ? ref : null,
    replyTo,
    mentionsEveryone: raw.mention_everyone === true,
    hasThread: isObj(raw.thread),
    poll: parsePoll(raw.poll),
  };
}

function parsePoll(raw: unknown): DiscordPollData | null {
  if (!isObj(raw) || !isObj(raw.question) || typeof raw.question.text !== 'string') return null;
  const counts = new Map<number, number>();
  const results = isObj(raw.results) && Array.isArray(raw.results.answer_counts) ? raw.results.answer_counts : [];
  for (const c of results) if (isObj(c) && typeof c.id === 'number' && typeof c.count === 'number') counts.set(c.id, c.count);
  const answers = (Array.isArray(raw.answers) ? raw.answers : []).slice(0, 10).flatMap((a, i) => {
    if (!isObj(a) || !isObj(a.poll_media) || typeof a.poll_media.text !== 'string') return [];
    const id = typeof a.answer_id === 'number' ? a.answer_id : i + 1;
    return [{ text: a.poll_media.text.slice(0, 55), count: counts.get(id) ?? null }];
  });
  return {
    question: raw.question.text.slice(0, 300),
    answers,
    multiselect: raw.allow_multiselect === true,
    expiresAt: typeof raw.expiry === 'string' ? raw.expiry : null,
    finalized: isObj(raw.results) && raw.results.is_finalized === true,
  };
}

const CHANNEL_KINDS = new Set([0, 4, 5, 10, 11, 12, 15]);

/** Valide un salon/fil renvoyé par l'API ; `null` pour les types ignorés (vocal, scène, annuaire…). */
export function parseGuildChannel(raw: unknown): DiscordGuildChannel | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !isSnowflake(raw.id) || typeof raw.name !== 'string') return null;
  if (typeof raw.type !== 'number' || !CHANNEL_KINDS.has(raw.type)) return null;
  const bits = (v: unknown) => (typeof v === 'string' && /^\d{1,20}$/.test(v) ? v : '0');
  const overwrites = (Array.isArray(raw.permission_overwrites) ? raw.permission_overwrites : []).flatMap((o) => {
    if (!isObj(o) || typeof o.id !== 'string' || !isSnowflake(o.id) || (o.type !== 0 && o.type !== 1)) return [];
    return [{ id: o.id, type: o.type === 0 ? ('role' as const) : ('member' as const), allow: bits(o.allow), deny: bits(o.deny) }];
  });
  const meta = isObj(raw.thread_metadata) ? raw.thread_metadata : null;
  return {
    id: raw.id,
    name: raw.name.slice(0, 100),
    type: raw.type as DiscordGuildChannel['type'],
    position: Number(raw.position) || 0,
    parentId: typeof raw.parent_id === 'string' && isSnowflake(raw.parent_id) ? raw.parent_id : null,
    topic: str(raw.topic, 1024),
    nsfw: raw.nsfw === true,
    slowmode: Number(raw.rate_limit_per_user) || 0,
    lastMessageId: typeof raw.last_message_id === 'string' ? raw.last_message_id : null,
    overwrites,
    ...(meta ? { archived: meta.archived === true, locked: meta.locked === true } : {}),
  };
}

/** Types de salons gérés par le SERVER MANAGER : 0 texte, 2 vocal, 4 catégorie, 5 annonces, 13 scène, 15 forum. */
const MANAGED_KINDS = new Set([0, 2, 4, 5, 13, 15]);

/** Valide un salon de structure (vocal et scène inclus) ; `null` pour les fils et types inconnus. Jamais de contenu de message. */
export function parseManagedChannel(raw: unknown): DiscordManagedChannel | null {
  if (!isObj(raw) || typeof raw.type !== 'number' || !MANAGED_KINDS.has(raw.type)) return null;
  const base = parseGuildChannelLoose(raw);
  if (!base) return null;
  return {
    ...base,
    type: raw.type as DiscordManagedChannel['type'],
    userLimit: Number(raw.user_limit) || 0,
    bitrate: Number(raw.bitrate) || 0,
  };
}

function parseGuildChannelLoose(raw: Record<string, unknown>): Omit<DiscordManagedChannel, 'type' | 'userLimit' | 'bitrate'> | null {
  if (typeof raw.id !== 'string' || !isSnowflake(raw.id) || typeof raw.name !== 'string') return null;
  const bits = (v: unknown) => (typeof v === 'string' && /^\d{1,20}$/.test(v) ? v : '0');
  const overwrites = (Array.isArray(raw.permission_overwrites) ? raw.permission_overwrites : []).flatMap((o) => {
    if (!isObj(o) || typeof o.id !== 'string' || !isSnowflake(o.id) || (o.type !== 0 && o.type !== 1)) return [];
    return [{ id: o.id, type: o.type === 0 ? ('role' as const) : ('member' as const), allow: bits(o.allow), deny: bits(o.deny) }];
  });
  return {
    id: raw.id,
    name: raw.name.slice(0, 100),
    position: Number(raw.position) || 0,
    parentId: typeof raw.parent_id === 'string' && isSnowflake(raw.parent_id) ? raw.parent_id : null,
    topic: str(raw.topic, 1024),
    nsfw: raw.nsfw === true,
    slowmode: Number(raw.rate_limit_per_user) || 0,
    overwrites,
  };
}
