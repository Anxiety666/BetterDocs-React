/**
 * Silhouettes ORIGINALES dessinées pour ce site (traits fins, aucune reprise d'image du jeu ni d'une source tierce).
 * Elles représentent une CLASSE d'objet (pistolet, fusil d'assaut…), jamais un modèle précis : ce sont des illustrations
 * génériques, à ne jamais présenter comme des captures ou des visuels officiels de ROB RUN. Purement décoratives (aria-hidden).
 */
export type GlyphKind = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'car' | 'helicopter' | 'generic';

/** Associe le type brut d'une fiche (anglais ou français) à une silhouette. */
export function glyphKindOf(type: string | null | undefined): GlyphKind {
  const t = (type ?? '').toLowerCase();
  if (/(smg|mitrailleur)/.test(t)) return 'smg';
  if (/(assault|assaut|rifle|fusil)/.test(t) && !/(pompe|sniper)/.test(t)) return 'rifle';
  if (/(shotgun|pompe)/.test(t)) return 'shotgun';
  if (/(sniper|marksman|tireur)/.test(t)) return 'sniper';
  if (/(pistol|pistolet|handgun)/.test(t)) return 'pistol';
  if (/(heli|hélico)/.test(t)) return 'helicopter';
  if (/(car|voiture|vehicle|véhicule)/.test(t)) return 'car';
  return 'generic';
}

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
  generic: (
    <>
      <path d="M20 14h80v20H20z" />
      <path d="M32 24h56M32 30h30" />
    </>
  ),
};

export function Glyph({ kind, className = '' }: { kind: GlyphKind; className?: string }) {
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
      Silhouettes et emblèmes : illustrations originales d’une classe d’arme, de véhicule ou d’une catégorie, pas des images du jeu.
    </p>
  );
}
