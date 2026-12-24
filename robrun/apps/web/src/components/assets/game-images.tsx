'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { Glyph, GlyphNote, type GlyphKind } from '../ui/glyphs';

/** `slug → chemin local` des seules images validées (voir `server/game-images.ts`). Vide par défaut : aucune image sans droit établi. */
const Ctx = createContext<Record<string, string>>({});

export function GameImagesProvider({ images, children }: { images: Record<string, string>; children: ReactNode }) {
  return <Ctx.Provider value={images}>{children}</Ctx.Provider>;
}

export const useGameImage = (slug: string | null | undefined): string | null => {
  const m = useContext(Ctx);
  return slug ? (m[slug.toLowerCase()] ?? null) : null;
};

/** Mention « silhouette originale » : affichée seulement tant que l'objet n'a PAS d'image validée (sinon elle serait fausse). */
export function SilhouetteNote({ slug }: { slug: string }) {
  return useGameImage(slug) ? null : <GlyphNote />;
}

/**
 * Visuel d'un objet : la vraie image du catalogue si elle est validée, sinon la silhouette ORIGINALE de sa classe (jamais présentée comme une image du
 * jeu). Dimensions réservées (pas de décalage de page), chargement différé, texte alternatif seulement si `label` est fourni.
 */
export function GameItemVisual({
  slug,
  kind,
  className = '',
  imgClassName = 'object-contain',
  label,
}: {
  slug?: string | null;
  kind: GlyphKind;
  className?: string;
  imgClassName?: string;
  label?: string;
}) {
  const src = useGameImage(slug);
  if (!src) return <Glyph kind={kind} seed={slug} className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fichier local pré-optimisé du catalogue central (jamais d'URL externe)
    <img
      src={src}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      width={192}
      height={192}
      data-game-image=""
      className={`${className} ${imgClassName}`}
    />
  );
}

/** Petite vignette d'un objet : rend RIEN sans image validée (aucune silhouette, aucun espace perdu), dimensions fixes sinon. */
export function GameImageThumb({ slug, size = 24, label }: { slug: string; size?: number; label?: string }) {
  const src = useGameImage(slug);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fichier local pré-optimisé du catalogue central (jamais d'URL externe)
    <img
      src={src}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      width={size}
      height={size}
      data-game-image=""
      className="shrink-0 object-contain"
    />
  );
}
