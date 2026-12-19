'use client';

import { GameIcon } from '@/components/ui/game-icon';
import { ERROR_ICON } from '@/lib/premium-art';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <GameIcon id={ERROR_ICON.server} size={96} />
      <p className="eyebrow">Erreur</p>
      <h1 className="text-3xl font-display font-medium">Une erreur est survenue</h1>
      <p className="text-dim">Le problème a été enregistré. Aucune information sensible n&apos;est affichée.</p>
      <button onClick={reset} className="btn btn-primary">
        Réessayer
      </button>
    </main>
  );
}
