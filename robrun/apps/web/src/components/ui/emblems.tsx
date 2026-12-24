/**
 * Emblèmes ORIGINAUX dessinés pour ce site : un par famille de contenu (clé, coffre, protection, objet, guide, mécanique, astuce,
 * glossaire, lieu). Dessins au trait, sans reprise d'image du jeu ni d'une source tierce : ce sont des illustrations génériques d'une
 * catégorie, jamais des captures ou visuels officiels de ROB RUN. Purement décoratifs (aria-hidden), moins de 2 Ko chacun.
 */
import { iconSrc } from '@/lib/game-icons';

export type EmblemKind = 'key' | 'vault' | 'armor' | 'item' | 'guide' | 'mechanic' | 'tip' | 'glossary' | 'location';

const E: Record<EmblemKind, React.ReactNode> = {
  key: (
    <>
      <circle cx="34" cy="30" r="13" />
      <circle cx="34" cy="30" r="5" />
      <path d="M47 30h58M88 30v12M99 30v9M77 30v8" />
      <path d="M12 52h96" opacity=".35" />
    </>
  ),
  vault: (
    <>
      <rect x="22" y="10" width="76" height="46" rx="5" />
      <circle cx="60" cy="33" r="14" />
      <circle cx="60" cy="33" r="3" />
      <path d="M60 19v6M60 41v6M46 33h6M68 33h6M50 23l4 4M70 43l-4-4M70 23l-4 4M50 43l4-4" />
      <path d="M30 56v5M90 56v5" />
    </>
  ),
  armor: (
    <>
      <path d="M60 8l30 9v18c0 14-12 22-30 28C42 57 30 49 30 35V17z" />
      <path d="M60 18v36M42 30h36" opacity=".55" />
    </>
  ),
  item: (
    <>
      <path d="M32 24h56l6 34H26z" />
      <path d="M46 24c0-9 6-14 14-14s14 5 14 14" />
      <path d="M50 38h20" opacity=".55" />
    </>
  ),
  guide: (
    <>
      <path d="M28 12h46a8 8 0 018 8v38H36a8 8 0 01-8-8z" />
      <path d="M82 20h10v38H36" opacity=".55" />
      <path d="M38 26h32M38 36h32M38 46h20" />
    </>
  ),
  mechanic: (
    <>
      <circle cx="60" cy="34" r="10" />
      <path d="M60 10v8M60 50v8M36 34h8M76 34h8M43 17l6 6M71 45l6 6M77 17l-6 6M49 45l-6 6" />
      <circle cx="96" cy="48" r="5" opacity=".55" />
      <circle cx="24" cy="20" r="4" opacity=".55" />
    </>
  ),
  tip: (
    <>
      <path d="M60 8a18 18 0 00-9 33c2 2 3 4 3 7h12c0-3 1-5 3-7A18 18 0 0060 8z" />
      <path d="M54 54h12M56 60h8" />
      <path d="M22 26h8M90 26h8M30 10l5 5M90 10l-5 5" opacity=".55" />
    </>
  ),
  glossary: (
    <>
      <path d="M30 12h52a6 6 0 016 6v44H36a6 6 0 01-6-6z" />
      <path d="M44 28h30M44 38h30" />
      <path d="M44 22h8" opacity=".55" />
      <path d="M92 20v38" opacity=".35" />
    </>
  ),
  location: (
    <>
      <path d="M60 58S38 40 38 26a22 22 0 0144 0c0 14-22 32-22 32z" />
      <circle cx="60" cy="26" r="7" />
      <path d="M14 58h92" opacity=".35" />
    </>
  ),
};

export const emblemKindOf = (kind: string): EmblemKind =>
  (
    ({
      KEY: 'key',
      HEIST: 'vault',
      ARMOR: 'armor',
      ITEM: 'item',
      GUIDE: 'guide',
      MECHANIC: 'mechanic',
      TIP: 'tip',
      GLOSSARY: 'glossary',
      LOCATION: 'location',
    }) as Record<string, EmblemKind | undefined>
  )[kind] ?? 'item';

/**
 * Illustration RASTER originale (phase 13.7) de chaque famille : objets détourés (classes génériques) ou petites scènes ; le dessin au
 * trait d'origine ne sert plus que de repli si le fichier manque au manifeste. Jamais une image du jeu.
 */
const EMBLEM_ART: Record<EmblemKind, { icon: string } | { scene: string }> = {
  key: { icon: 'objet-cle' },
  vault: { icon: 'objet-caisse' },
  armor: { icon: 'objet-armure' },
  item: { icon: 'objet-sac' },
  guide: { scene: 'cat-guides' },
  mechanic: { scene: 'cat-mecaniques' },
  tip: { scene: 'cat-astuces' },
  glossary: { scene: 'cat-glossaire' },
  location: { scene: 'cat-braquages' },
};

export function Emblem({ kind, className = '' }: { kind: EmblemKind; className?: string }) {
  const art = EMBLEM_ART[kind];
  if ('scene' in art) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- illustration statique locale décorative
      <img src={`/scenes/${art.scene}.webp`} alt="" aria-hidden="true" loading="lazy" className={`${className} rounded-md object-cover`} />
    );
  }
  const src = iconSrc(art.icon, 256);
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- icône statique locale décorative
      <img src={src} alt="" aria-hidden="true" loading="lazy" className={`${className} object-contain`} />
    );
  }
  return (
    <svg
      viewBox="0 0 120 64"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {E[kind]}
    </svg>
  );
}
