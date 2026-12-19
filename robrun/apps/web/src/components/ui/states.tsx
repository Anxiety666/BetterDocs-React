import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { EMPTY_ICON } from '@/lib/premium-art';
import { GameIcon } from './game-icon';

/** États standard d'un bloc de données : chargement, erreur, indisponible, vide. Jamais de chiffre inventé. */
export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-6 text-sm text-dim">
      <span className="size-4 animate-spin rounded-full border-2 border-line border-t-crimson" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
      <Icon name="alert" className="size-4 shrink-0 text-signal" />
      <p className="flex-1">{message}</p>
      {onRetry && (
        <button type="button" className="btn !py-1.5" onClick={onRetry}>
          <Icon name="refresh" className="size-4" /> Réessayer
        </button>
      )}
    </div>
  );
}

export function Unavailable({ what }: { what: string }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-lg border border-dashed border-line p-4 text-sm text-dim">
      <Icon name="alert" className="size-4 shrink-0 text-gold" />
      <p>{what} : donnée momentanément indisponible. Aucune valeur n&apos;est affichée plutôt qu&apos;une valeur inexacte.</p>
    </div>
  );
}

export function Empty({ children, kind = 'chest' }: { children: ReactNode; kind?: 'chest' | 'search' }) {
  return (
    <div className="empty-state flex items-center gap-4 rounded-lg border border-dashed border-line p-4 text-sm text-dim">
      <GameIcon id={EMPTY_ICON[kind]} size={48} className="empty-state-art" />
      <p className="min-w-0 flex-1">{children}</p>
    </div>
  );
}
