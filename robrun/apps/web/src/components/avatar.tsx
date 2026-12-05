import { avatarUrl } from '@robrun/core';

export function Avatar({
  discordId,
  hash,
  size = 40,
  className = '',
}: {
  discordId: string;
  hash: string | null;
  size?: number;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl(discordId, hash, size >= 96 ? 256 : 128)}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`rounded-full bg-panel-2 object-cover ring-1 ring-line ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
