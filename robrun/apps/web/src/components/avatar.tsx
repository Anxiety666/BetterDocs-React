import { avatarUrl } from '@robrun/core';
import { MemberAvatar } from './member-avatar';

/** Avatar Discord d'un utilisateur connecté ; l'initiale s'affiche si l'image ne charge pas (jamais d'image cassée). */
export function Avatar({
  discordId,
  hash,
  size = 40,
  name = '?',
  className = '',
}: {
  discordId: string;
  hash: string | null;
  size?: number;
  name?: string;
  className?: string;
}) {
  return <MemberAvatar src={avatarUrl(discordId, hash, size >= 96 ? 256 : 128)} size={size} name={name} className={className} />;
}
