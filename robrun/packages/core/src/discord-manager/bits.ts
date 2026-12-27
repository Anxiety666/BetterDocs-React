/**
 * Droits Discord connus du SERVER MANAGER (phase 13.7.5) : bit, libellé français, niveau de danger.
 * Les bits viennent de la documentation officielle de Discord. Un bit inconnu est conservé tel quel (jamais perdu à l'écriture).
 */
export type Danger = 'normal' | 'sensible' | 'critique';

export interface DiscordBit {
  name: string;
  bit: bigint;
  label: string;
  danger: Danger;
}

const b = (shift: number) => 1n << BigInt(shift);

export const DISCORD_BITS: readonly DiscordBit[] = [
  { name: 'CREATE_INSTANT_INVITE', bit: b(0), label: 'Créer une invitation', danger: 'normal' },
  { name: 'KICK_MEMBERS', bit: b(1), label: 'Expulser des membres', danger: 'sensible' },
  { name: 'BAN_MEMBERS', bit: b(2), label: 'Bannir des membres', danger: 'sensible' },
  { name: 'ADMINISTRATOR', bit: b(3), label: 'Administrateur (tous les droits)', danger: 'critique' },
  { name: 'MANAGE_CHANNELS', bit: b(4), label: 'Gérer les salons', danger: 'sensible' },
  { name: 'MANAGE_GUILD', bit: b(5), label: 'Gérer le serveur', danger: 'critique' },
  { name: 'ADD_REACTIONS', bit: b(6), label: 'Ajouter des réactions', danger: 'normal' },
  { name: 'VIEW_AUDIT_LOG', bit: b(7), label: 'Voir le journal d’audit', danger: 'sensible' },
  { name: 'PRIORITY_SPEAKER', bit: b(8), label: 'Voix prioritaire', danger: 'normal' },
  { name: 'STREAM', bit: b(9), label: 'Partager son écran', danger: 'normal' },
  { name: 'VIEW_CHANNEL', bit: b(10), label: 'Voir les salons', danger: 'normal' },
  { name: 'SEND_MESSAGES', bit: b(11), label: 'Envoyer des messages', danger: 'normal' },
  { name: 'SEND_TTS_MESSAGES', bit: b(12), label: 'Envoyer des messages TTS', danger: 'normal' },
  { name: 'MANAGE_MESSAGES', bit: b(13), label: 'Gérer les messages', danger: 'sensible' },
  { name: 'EMBED_LINKS', bit: b(14), label: 'Intégrer des liens', danger: 'normal' },
  { name: 'ATTACH_FILES', bit: b(15), label: 'Joindre des fichiers', danger: 'normal' },
  { name: 'READ_MESSAGE_HISTORY', bit: b(16), label: 'Lire l’historique', danger: 'normal' },
  { name: 'MENTION_EVERYONE', bit: b(17), label: 'Mentionner @everyone et tous les rôles', danger: 'sensible' },
  { name: 'USE_EXTERNAL_EMOJIS', bit: b(18), label: 'Utiliser des émojis externes', danger: 'normal' },
  { name: 'VIEW_GUILD_INSIGHTS', bit: b(19), label: 'Voir les statistiques du serveur', danger: 'normal' },
  { name: 'CONNECT', bit: b(20), label: 'Se connecter en vocal', danger: 'normal' },
  { name: 'SPEAK', bit: b(21), label: 'Parler en vocal', danger: 'normal' },
  { name: 'MUTE_MEMBERS', bit: b(22), label: 'Rendre muet en vocal', danger: 'sensible' },
  { name: 'DEAFEN_MEMBERS', bit: b(23), label: 'Mettre en sourdine', danger: 'sensible' },
  { name: 'MOVE_MEMBERS', bit: b(24), label: 'Déplacer des membres en vocal', danger: 'sensible' },
  { name: 'USE_VAD', bit: b(25), label: 'Détection de la voix', danger: 'normal' },
  { name: 'CHANGE_NICKNAME', bit: b(26), label: 'Changer son pseudo', danger: 'normal' },
  { name: 'MANAGE_NICKNAMES', bit: b(27), label: 'Gérer les pseudos', danger: 'sensible' },
  { name: 'MANAGE_ROLES', bit: b(28), label: 'Gérer les rôles', danger: 'critique' },
  { name: 'MANAGE_WEBHOOKS', bit: b(29), label: 'Gérer les webhooks', danger: 'sensible' },
  { name: 'MANAGE_GUILD_EXPRESSIONS', bit: b(30), label: 'Gérer les émojis et autocollants', danger: 'sensible' },
  { name: 'USE_APPLICATION_COMMANDS', bit: b(31), label: 'Utiliser les commandes d’application', danger: 'normal' },
  { name: 'REQUEST_TO_SPEAK', bit: b(32), label: 'Demander la parole (scène)', danger: 'normal' },
  { name: 'MANAGE_EVENTS', bit: b(33), label: 'Gérer les évènements', danger: 'sensible' },
  { name: 'MANAGE_THREADS', bit: b(34), label: 'Gérer les fils', danger: 'sensible' },
  { name: 'CREATE_PUBLIC_THREADS', bit: b(35), label: 'Créer des fils publics', danger: 'normal' },
  { name: 'CREATE_PRIVATE_THREADS', bit: b(36), label: 'Créer des fils privés', danger: 'normal' },
  { name: 'USE_EXTERNAL_STICKERS', bit: b(37), label: 'Utiliser des autocollants externes', danger: 'normal' },
  { name: 'SEND_MESSAGES_IN_THREADS', bit: b(38), label: 'Envoyer des messages dans les fils', danger: 'normal' },
  { name: 'USE_EMBEDDED_ACTIVITIES', bit: b(39), label: 'Utiliser les activités', danger: 'normal' },
  { name: 'MODERATE_MEMBERS', bit: b(40), label: 'Exclure temporairement des membres', danger: 'sensible' },
  { name: 'CREATE_POLLS', bit: b(49), label: 'Créer des sondages', danger: 'normal' },
  { name: 'PIN_MESSAGES', bit: b(51), label: 'Épingler des messages', danger: 'normal' },
] as const;

const byName = new Map(DISCORD_BITS.map((d) => [d.name, d.bit]));
/** Bit par nom ; un nom inconnu lève une erreur (faute de frappe = bug, jamais un droit à 0 silencieux). */
export function bitOf(name: string): bigint {
  const v = byName.get(name);
  if (v === undefined) throw new Error(`Droit Discord inconnu : ${name}`);
  return v;
}

export const ALL_BITS = (1n << 64n) - 1n;

/** Masque décimal Discord → bigint ; toute valeur invalide = 0 (refus par défaut). */
export function parseBits(value: string | undefined | null): bigint {
  return typeof value === 'string' && /^\d{1,20}$/.test(value) ? BigInt(value) & ALL_BITS : 0n;
}

export const hasBit = (perms: bigint, bit: bigint): boolean => (perms & bit) === bit;

/** Droit qu'un rôle créé ou modifié par le site ne peut JAMAIS porter (le site n'accorde pas ce pouvoir). */
export const FORBIDDEN_FOR_SITE = bitOf('ADMINISTRATOR');

export interface DecodedBit {
  name: string;
  label: string;
  danger: Danger;
}

export function decodeBits(perms: bigint): DecodedBit[] {
  return DISCORD_BITS.filter((d) => hasBit(perms, d.bit)).map(({ name, label, danger }) => ({ name, label, danger }));
}

/** Différence entre deux masques (comparateur de rôles). */
export function diffBits(a: bigint, other: bigint): { onlyA: DecodedBit[]; onlyB: DecodedBit[]; common: DecodedBit[] } {
  return { onlyA: decodeBits(a & ~other), onlyB: decodeBits(other & ~a), common: decodeBits(a & other) };
}

/** Plus haut niveau de danger d'un masque. */
export function dangerOf(perms: bigint): Danger {
  const d = decodeBits(perms);
  if (d.some((x) => x.danger === 'critique')) return 'critique';
  if (d.some((x) => x.danger === 'sensible')) return 'sensible';
  // Un bit que nous ne connaissons pas (ajouté par Discord depuis) est traité comme sensible : fermé par défaut.
  const known = DISCORD_BITS.reduce((m, x) => m | x.bit, 0n);
  if ((perms & ~known) !== 0n) return 'sensible';
  return 'normal';
}
