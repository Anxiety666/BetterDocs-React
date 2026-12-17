import { iconSrc } from '@/lib/game-icons';

/**
 * Point d'intégration de la bibliothèque d'icônes raster. Tant qu'une icône n'est pas dans le manifeste (`game-icons.manifest.json`),
 * le composant ne rend RIEN : aucune requête, aucune image cassée. Décorative par défaut (`alt=""`) ; fournir `label` si l'icône porte
 * seule le sens.
 */
export function GameIcon({ id, size = 24, label, className }: { id: string; size?: number; label?: string; className?: string }) {
  const src = iconSrc(id, size * 2); // ×2 : écrans à forte densité
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- icônes locales pré-dimensionnées par taille (comme dashboard-hq)
    <img
      src={src}
      width={size}
      height={size}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
}
