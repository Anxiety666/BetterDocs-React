/**
 * Silhouettes ORIGINALES dessinées pour ce site (traits fins, aucune reprise d'image du jeu ni d'une source tierce).
 * Elles représentent une CLASSE d'objet (pistolet, fusil d'assaut…), jamais un modèle précis : ce sont des illustrations
 * génériques, à ne jamais présenter comme des captures ou des visuels officiels de ROB RUN. Purement décoratives (aria-hidden).
 */
import { glyphArtId, glyphKindOf, type GlyphKind } from '@/lib/glyph-kind';
import { iconSrc } from '@/lib/game-icons';

export { glyphKindOf, type GlyphKind };

const P: Record<GlyphKind, React.ReactNode> = {
  pistol: (
    <>
      <path d="M18 14h68v10H52l-4 4H18z" />
      <path d="M52 24l-6 18h12l5-14" />
      <path d="M40 28c2 3 6 3 8 0" />
      <path d="M86 17h6M24 14v-3h6v3" />
    </>
  ),
  smg: (
    <>
      <path d="M22 16h66v10H22z" />
      <path d="M88 19h14" />
      <path d="M52 26l-2 16h9l3-16" />
      <path d="M36 26l-4 10h8l3-10" />
      <path d="M22 18l-12 4v8l12 0" />
      <path d="M60 12h18v4H60z" />
    </>
  ),
  rifle: (
    <>
      <path d="M26 17h60v8H26z" />
      <path d="M86 20h24" />
      <path d="M66 17v-5h16v5" />
      <path d="M46 25l-3 8c4 2 8 1 10-2l-1-6" />
      <path d="M62 25c2 5 6 9 12 9" />
      <path d="M26 18l-14 3v9l14 1" />
      <path d="M92 17v-3h10v3" />
    </>
  ),
  shotgun: (
    <>
      <path d="M24 20h84" />
      <path d="M24 25h84" />
      <path d="M70 25h16v5H70z" />
      <path d="M44 22H24l-12 4v8l14 0 10-8z" />
      <path d="M44 20v-3h14v3" />
      <path d="M56 25c1 4 4 7 8 7" />
    </>
  ),
  sniper: (
    <>
      <path d="M28 20h62v7H28z" />
      <path d="M90 23h26" />
      <path d="M40 20v-4M70 20v-4M38 14h36" />
      <path d="M28 22l-14 2v8l14 0" />
      <path d="M52 27l-2 9h8l2-9" />
      <path d="M96 27l-8 12M96 27l8 12" />
    </>
  ),
  car: (
    <>
      <path d="M10 32V24c0-2 2-4 4-4h12l10-9h30l14 9h16c3 0 6 3 6 6v6" />
      <path d="M10 32h100" />
      <path d="M38 20l8-7h20l10 7z" />
      <circle cx="34" cy="34" r="7" />
      <circle cx="88" cy="34" r="7" />
    </>
  ),
  helicopter: (
    <>
      <path d="M44 20c-14 0-22 6-22 12 0 3 3 5 7 5h38c8 0 14-5 14-11l16-6" />
      <path d="M92 26l14-10" />
      <path d="M34 10h56M62 10v8" />
      <path d="M26 44h50M38 37v7M64 37v7" />
    </>
  ),
  ammo: (
    <>
      <path d="M30 40V24c0-4 3-8 6-10 3 2 6 6 6 10v16z" />
      <path d="M30 34h12" />
      <path d="M54 40V24c0-4 3-8 6-10 3 2 6 6 6 10v16z" />
      <path d="M54 34h12" />
      <path d="M78 40V24c0-4 3-8 6-10 3 2 6 6 6 10v16z" />
      <path d="M78 34h12" />
    </>
  ),
  grenade: (
    <>
      <path d="M60 18c-10 0-16 7-16 15s6 11 16 11 16-3 16-11-6-15-16-15z" />
      <path d="M50 26h20M48 32h24M50 38h20" />
      <path d="M56 18v-5h8v5M64 13l10-3" />
      <circle cx="77" cy="9" r="3" />
    </>
  ),
  armor: (
    <>
      <path d="M40 8l-10 7 4 11v18h52V26l4-11-10-7c-3 4-6 6-10 6s-7-2-10-6z" />
      <path d="M60 14v30M44 30h32" />
    </>
  ),
  helmet: (
    <>
      <path d="M34 32a26 20 0 0 1 52 0v5H34z" />
      <path d="M34 37h52M50 18h20" />
    </>
  ),
  bag: (
    <>
      <path d="M38 22h44l5 22H33z" />
      <path d="M48 22v-5a12 7 0 0 1 24 0v5" />
      <path d="M44 33h32M60 30v6" />
    </>
  ),
  medical: (
    <>
      <path d="M30 14h60v28H30z" />
      <path d="M50 14v-5h20v5" />
      <path d="M60 21v14M53 28h14" />
    </>
  ),
  key: (
    <>
      <circle cx="34" cy="24" r="9" />
      <path d="M43 24h48M78 24v9M86 24v7M68 24v6" />
    </>
  ),
  tool: (
    <>
      <path d="M26 42l30-22" />
      <path d="M56 20a11 11 0 1 1 14-9l-6 6 5 5 6-4a11 11 0 0 1-16 8" />
    </>
  ),
  cargo: (
    <>
      <path d="M42 6h36v36H42z" />
      <path d="M48 14h24M48 20h24M48 26h16M48 32h20" />
    </>
  ),
  evidence: (
    <>
      <path d="M38 10h44v32H38z" />
      <path d="M38 17h44M46 28h28M50 35h16" />
    </>
  ),
  trophy: (
    <>
      <path d="M44 8h32v10c0 8-6 13-16 13s-16-5-16-13z" />
      <path d="M44 12h-7c0 7 3 9 7 9M76 12h7c0 7-3 9-7 9M60 31v8M49 40h22" />
    </>
  ),
  bottle: (
    <>
      <path d="M54 6h12v10l6 8v20H48V24l6-8z" />
      <path d="M48 32h24" />
    </>
  ),
  cog: (
    <>
      <circle cx="60" cy="24" r="9" />
      <circle cx="60" cy="24" r="3" />
      <path d="M60 9v6M60 33v6M45 24h6M69 24h6M49 13l4 4M67 31l4 4M71 13l-4 4M53 31l-4 4" />
    </>
  ),
  drug: (
    <>
      <path d="M42 33l15-15a8 8 0 0 1 11 11L53 44a8 8 0 0 1-11-11z" />
      <path d="M50 25l11 11" />
      <path d="M78 36c0-9 6-14 14-16 0 9-5 15-14 16z" />
    </>
  ),
  cash: (
    <>
      <path d="M22 12h76v26H22z" />
      <circle cx="60" cy="25" r="7" />
      <path d="M30 19h5M85 31h5" />
    </>
  ),
  chip: (
    <>
      <circle cx="60" cy="24" r="16" />
      <circle cx="60" cy="24" r="8" />
      <path d="M60 8v5M60 35v5M44 24h5M71 24h5" />
    </>
  ),
  phone: (
    <>
      <path d="M50 5h20v38H50z" />
      <path d="M56 39h8M57 9h6" />
    </>
  ),
  jewel: (
    <>
      <circle cx="60" cy="32" r="10" />
      <path d="M53 16l7-8 7 8-7 9z" />
    </>
  ),
  crate: (
    <>
      <path d="M38 19h44v22H38z" />
      <path d="M34 12h52v7H34z" />
      <path d="M53 27h14" />
    </>
  ),
  kit: (
    <>
      <path d="M32 19h56v23H32z" />
      <path d="M50 19v-5h20v5" />
      <path d="M32 29h56M55 29v5h10v-5" />
    </>
  ),
  cabinet: (
    <>
      <path d="M42 6h36v36H42z" />
      <path d="M42 24h36M60 6v36M64 14h4M64 32h4" />
    </>
  ),
  house: (
    <>
      <path d="M28 24l32-17 32 17" />
      <path d="M38 22v21h44V22" />
      <path d="M54 43V31h12v12" />
    </>
  ),
  workbench: (
    <>
      <path d="M24 20h72v6H24z" />
      <path d="M30 26v16M90 26v16" />
      <path d="M44 20v-7h14v7M72 20l5-9" />
    </>
  ),
  padlock: (
    <>
      <path d="M42 22h36v21H42z" />
      <path d="M49 22v-6a11 11 0 0 1 22 0v6" />
      <path d="M60 30v6" />
    </>
  ),
  generic: (
    <>
      <path d="M20 14h80v20H20z" />
      <path d="M32 24h56M32 30h30" />
    </>
  ),
};

export function Glyph({ kind, className = '', seed }: { kind: GlyphKind; className?: string; seed?: string | null }) {
  const art = glyphArtId(kind, seed);
  const src = art ? iconSrc(art, 256) : null;
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- illustration locale pré-dimensionnée (jamais d'URL externe)
      <img src={src} alt="" aria-hidden="true" loading="lazy" decoding="async" className={`${className} object-contain`} />
    );
  return (
    <svg
      viewBox="0 0 120 48"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {P[kind]}
    </svg>
  );
}

/** Mention à placer près des silhouettes : on ne présente jamais un dessin générique comme une image officielle. */
export function GlyphNote() {
  return (
    <p className="text-xs text-muted">
      Illustrations originales et génériques d’une classe d’arme, de véhicule ou d’objet (temporaires) : ce ne sont pas des images du jeu.
    </p>
  );
}
