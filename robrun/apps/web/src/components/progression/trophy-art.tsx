import type { ReactNode } from 'react';
import manifest from '@/lib/progression-art.manifest.json';
import { iconSrc } from '@/lib/game-icons';
import { MEDAL_ICON, trophyHeroIcon } from '@/lib/premium-art';

/**
 * Médailles de trophées : ORIGINALES, dessinées en vectoriel (métal à reflets, biseau, liseré de rareté). Ce sont des visuels PROVISOIRES neutres :
 * l'emplacement raster définitif `public/progression/<clé>.webp` est prévu — dès qu'une image autorisée est déclarée dans
 * `lib/progression-art.manifest.json` (clé → fichier), elle remplace la médaille vectorielle. Aucune image du jeu, aucune génération payante.
 */
export type RarityId = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export const RARITY_STYLE: Record<RarityId, { label: string; hi: string; mid: string; lo: string; glow: string }> = {
  COMMON: { label: 'Commun', hi: '#c9ccd4', mid: '#8d919c', lo: '#555963', glow: '#9aa6bb' },
  UNCOMMON: { label: 'Peu commun', hi: '#9be3c0', mid: '#52c48f', lo: '#2b7a57', glow: '#52c48f' },
  RARE: { label: 'Rare', hi: '#a9d4f5', mid: '#62aee6', lo: '#2f6c9c', glow: '#62aee6' },
  EPIC: { label: 'Épique', hi: '#d4b8f7', mid: '#b07cf0', lo: '#6b3fa6', glow: '#b07cf0' },
  LEGENDARY: { label: 'Légendaire', hi: '#ffe3a1', mid: '#f2b84b', lo: '#a8741a', glow: '#f2b84b' },
};

const GLYPH: Record<string, ReactNode> = {
  banner: <path d="M36 28h28v30l-14-8-14 8zM36 28v-6" />,
  bolt: <path d="M52 22L38 50h10l-4 18 16-30H50z" />,
  book: <path d="M32 30c6-3 12-3 18 0 6-3 12-3 18 0v32c-6-3-12-3-18 0-6-3-12-3-18 0zM50 30v32" />,
  cap: <path d="M28 40l22-10 22 10-22 10zM38 46v10c8 6 16 6 24 0V46" />,
  coin: <path d="M50 28a18 18 0 100 36 18 18 0 000-36zM44 46h12M50 40v12" />,
  cycle: <path d="M62 38a16 16 0 00-28 4M38 58a16 16 0 0028-4M64 30v10H54M36 66V56h10" />,
  flame: <path d="M50 26c2 10 12 14 12 28a12 12 0 01-24 0c0-8 5-10 6-18 4 2 6 4 6 8 2-4 2-10 0-18z" />,
  link: <path d="M44 56l12-12M40 48l-4 4a8 8 0 0012 12l4-4M60 52l4-4a8 8 0 00-12-12l-4 4" />,
  peak: <path d="M26 62l18-28 10 14 8-10 12 24zM44 34l4 8" />,
  quill: <path d="M62 26c-18 2-28 14-30 34 12-2 26-12 30-34zM34 62l14-18" />,
  scroll: <path d="M34 30h28a6 6 0 016 6v26H40a6 6 0 01-6-6zM40 40h20M40 48h20M40 56h12" />,
  star: <path d="M50 26l6 14 15 2-11 10 3 15-13-8-13 8 3-15-11-10 15-2z" />,
  target: <path d="M50 28a20 20 0 100 40 20 20 0 000-40zM50 38a10 10 0 100 20 10 10 0 000-20zM50 48h.1" />,
  time: <path d="M50 28a20 20 0 100 40 20 20 0 000-40zM50 38v11l8 5" />,
  secret: <path d="M42 46v-4a8 8 0 0116 0v4M38 46h24v18H38zM50 53v5" />,
};

function shape(r: RarityId): string {
  switch (r) {
    case 'COMMON':
      return 'M50 8a42 42 0 100 84 42 42 0 000-84z';
    case 'UNCOMMON':
      return 'M50 6l8 6 10-2 5 9 10 3 1 10 8 6-4 10 2 10-9 5-3 10-10 1-6 8-10-4-10 4-6-8-10-1-3-10-9-5 2-10-4-10 8-6 1-10 10-3 5-9 10 2z';
    case 'RARE':
      return 'M50 6l38 22v44L50 94 12 72V28z';
    case 'EPIC':
      return 'M50 6l32 12 10 32-10 32-32 12-32-12L8 50l10-32z';
    case 'LEGENDARY':
      return 'M50 4l10 18 20-6-4 20 18 10-18 10 4 20-20-6-10 18-10-18-20 6 4-20L2 46l18-10-4-20 20 6z';
  }
}

export function TrophyArt({
  emblem,
  rarity,
  locked = false,
  size = 72,
  artKey,
  tier,
}: {
  emblem: string;
  rarity: RarityId | null;
  locked?: boolean;
  size?: number;
  artKey?: string;
  tier?: number;
}) {
  const r: RarityId = rarity ?? 'COMMON';
  const file = artKey ? (manifest as Record<string, string>)[artKey] : undefined;
  if (file && !locked) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- emplacement raster définitif (statique, local)
      <img
        src={`/progression/${file}`}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className="shrink-0 object-contain"
      />
    );
  }
  const st = RARITY_STYLE[r];
  // Médaille raster premium (phase 13.4.2) : la matière monte avec la rareté. Un accomplissement secret verrouillé garde la silhouette vectorielle « ? ».
  // Phase 13.6.1 : huit lignes de trophées ont leur objet illustré (sablier, coupe, cible…) ; verrouillé = atténué avec cadenas (aperçu de récompense).
  const hero = artKey && !(locked && rarity === null) ? trophyHeroIcon(artKey) : null;
  const medal = locked && rarity === null ? null : iconSrc(hero ?? MEDAL_ICON[r], size * 2);
  if (medal)
    return (
      <span
        className={`${hero ? 'trophy-hero ' : ''}medal-art trophy-art shrink-0`}
        data-rarity={r}
        data-locked={locked ? 'true' : undefined}
        style={{ width: size, height: size, ['--c' as string]: st.glow }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- médaille locale pré-dimensionnée */}
        <img src={medal} width={size} height={size} alt="" aria-hidden="true" loading="lazy" decoding="async" />
        {locked && (
          <svg
            className="medal-lock"
            viewBox="0 0 24 24"
            width={Math.max(14, size / 3.5)}
            height={Math.max(14, size / 3.5)}
            aria-hidden="true"
            focusable="false"
          >
            <path d="M7 11V8a5 5 0 0110 0v3M5 11h14v10H5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    );
  const id = `tr-${r}-${emblem}-${locked ? 'l' : 'u'}-${tier ?? 0}`;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={`trophy-art shrink-0 ${locked ? 'trophy-locked' : 'trophy-unlocked'}`}
      data-rarity={r}
    >
      <defs>
        <linearGradient id={`${id}-m`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={locked ? '#3a3840' : st.hi} />
          <stop offset="0.5" stopColor={locked ? '#2a282e' : st.mid} />
          <stop offset="1" stopColor={locked ? '#1c1a20' : st.lo} />
        </linearGradient>
        <radialGradient id={`${id}-s`} cx="0.35" cy="0.25" r="0.7">
          <stop offset="0" stopColor="#fff" stopOpacity={locked ? 0.05 : 0.45} />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={shape(r)} transform="translate(0 3)" fill="#000" opacity=".35" />
      <path d={shape(r)} fill={`url(#${id}-m)`} stroke={locked ? '#4a4750' : st.hi} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={shape(r)} fill={`url(#${id}-s)`} />
      <circle
        cx="50"
        cy="48"
        r="29"
        fill={locked ? '#17151a' : '#0b0a0d'}
        fillOpacity={locked ? 0.7 : 0.38}
        stroke="#fff"
        strokeOpacity=".16"
      />
      <g
        fill="none"
        stroke={locked ? '#6d6a74' : '#fff'}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(0 -2)"
      >
        {locked ? GLYPH.secret : (GLYPH[emblem] ?? GLYPH.star)}
      </g>
    </svg>
  );
}

export const RARITY_ORDER: RarityId[] = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'];
