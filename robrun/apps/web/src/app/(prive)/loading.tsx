import { ScenePhoto } from '@/components/ui/hero';

/** Squelette affiché pendant le chargement d'une page privée (titre, puis une grille de cartes), sans texte inventé. */
export default function Loading() {
  return (
    <div role="status" aria-label="Chargement de la page" className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <div className="hero relative min-h-24 overflow-hidden rounded-2xl p-5 sm:min-h-32" aria-hidden="true">
        <ScenePhoto name="fond-chargement" />
        <div className="relative space-y-3">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-9 w-2/3 max-w-md" />
          <div className="skeleton h-4 w-full max-w-xl" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="card space-y-3 p-4">
            <div className="skeleton h-8 w-20" />
            <div className="skeleton h-4 w-3/4" />
            <div className="skeleton h-3 w-full" />
          </div>
        ))}
      </div>
      <span className="sr-only">Chargement…</span>
    </div>
  );
}
