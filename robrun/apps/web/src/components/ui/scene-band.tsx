import type { CSSProperties, ReactNode } from 'react';

/**
 * Bandeau d'illustration originale (phase 13.7) : `public/scenes/<scene>.webp`. L'image est purement décorative (`aria-hidden`
 * n'est pas nécessaire : c'est un fond CSS) ; le titre et le texte portent toute l'information. Jamais une image du jeu.
 */
export function SceneBand({ scene, title, children }: { scene: string; title: string; children?: ReactNode }) {
  return (
    <section className="scene-band" style={{ '--scene': `url(/scenes/${scene}.webp)` } as CSSProperties} aria-label={title}>
      <div>
        <h2 className="scene-band-title">{title}</h2>
        {children && <p className="text-sm text-dim">{children}</p>}
      </div>
    </section>
  );
}
