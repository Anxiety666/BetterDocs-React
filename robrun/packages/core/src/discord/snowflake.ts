const SNOWFLAKE = /^\d{17,20}$/;
const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/;

export function isSnowflake(v: unknown): v is string {
  return typeof v === 'string' && SNOWFLAKE.test(v);
}

/** URL d'avatar sûre (hash validé), ou avatar par défaut si absent / invalide. */
export function avatarUrl(discordId: string, hash: string | null | undefined, size = 128): string {
  if (isSnowflake(discordId) && hash && AVATAR_HASH.test(hash)) {
    const ext = hash.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${discordId}/${hash}.${ext}?size=${size}`;
  }
  const index = isSnowflake(discordId) ? Number((BigInt(discordId) >> 22n) % 6n) : 0;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}
