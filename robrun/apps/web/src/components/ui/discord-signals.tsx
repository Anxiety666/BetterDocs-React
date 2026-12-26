/**
 * Identité visuelle du centre Discord (phase 13.7.4) : indicateurs d'état de synchronisation et icônes de modération.
 * Dessins vectoriels ORIGINAUX (jamais des éléments de l'interface de Discord) ; l'état est porté par la FORME et le texte,
 * jamais par la couleur seule. Animations coupées par « réduire les animations » (voir `.dcc-sig-*` dans globals.css).
 */
import type { ReactElement } from 'react';
import { iconSrc } from '@/lib/game-icons';
import { GameIcon } from './game-icon';

const SYNC_LAMP: Record<string, string> = {
  live: 'etat-direct',
  connecting: 'etat-reconnexion',
  polling: 'etat-repli',
  offline: 'etat-coupe',
};

export type SyncState = 'live' | 'connecting' | 'polling' | 'offline';

const SYNC_LABEL: Record<SyncState, string> = {
  live: 'Temps réel',
  connecting: 'Connexion…',
  polling: 'Interrogation 6 s',
  offline: 'Déconnecté',
};

export function syncLabel(state: SyncState): string {
  return SYNC_LABEL[state];
}

/** Pastille d'état : ondes (temps réel), anneau en pointillés (connexion), horloge (repli), barre (hors ligne). */
export function SyncGlyph({ state, size = 14 }: { state: SyncState; size?: number }): ReactElement {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': true,
    className: `dcc-sig dcc-sig-${state}`,
  } as const;
  if (state === 'live')
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" />
        <path className="dcc-sig-wave" d="M4.6 4.6a4.8 4.8 0 0 0 0 6.8M11.4 4.6a4.8 4.8 0 0 1 0 6.8" />
        <path className="dcc-sig-wave dcc-sig-wave-2" d="M2.6 2.6a7.6 7.6 0 0 0 0 10.8M13.4 2.6a7.6 7.6 0 0 1 0 10.8" opacity=".55" />
      </svg>
    );
  if (state === 'connecting')
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle className="dcc-sig-ring" cx="8" cy="8" r="5.5" strokeDasharray="3 3.2" />
      </svg>
    );
  if (state === 'polling')
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="8" cy="8" r="5.5" />
        <path d="M8 5v3.2l2 1.3" />
      </svg>
    );
  return (
    <svg {...common} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="8" cy="8" r="5.5" />
      <path d="M4.3 11.7l7.4-7.4" />
    </svg>
  );
}

const SYNC_TONE: Record<SyncState, string> = {
  live: 'text-emerald-300',
  connecting: 'text-amber-300',
  polling: 'text-sky-300',
  offline: 'text-crimson',
};

/** Étiquette complète (forme + texte) ; `role="status"` pour que le changement d'état soit annoncé poliment. */
export function SyncBadge({ state, detail, lamp = false }: { state: SyncState; detail?: string; lamp?: boolean }): ReactElement {
  const lampOk = lamp && iconSrc(SYNC_LAMP[state] ?? 'etat-coupe', 40) !== null;
  return (
    <span className={`inline-flex items-center gap-1.5 ${SYNC_TONE[state]}`} role="status">
      {lampOk ? <GameIcon id={SYNC_LAMP[state] ?? 'etat-coupe'} size={20} /> : <SyncGlyph state={state} />}
      <span className="text-dim">
        {SYNC_LABEL[state]}
        {detail ? ` · ${detail}` : ''}
      </span>
    </span>
  );
}

export type ModerationGlyphKind = 'WARN' | 'TIMEOUT' | 'KICK' | 'BAN' | 'DELETE_MESSAGE' | 'REPORT';

/** Icônes de modération (trait unique, 16 px) : avertissement, sablier, porte, interdit, message barré, drapeau. */
export function ModerationGlyph({ kind, size = 16 }: { kind: ModerationGlyphKind; size?: number }): ReactElement {
  const p = {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  } as const;
  switch (kind) {
    case 'WARN':
      return (
        <svg {...p}>
          <path d="M8 2.2l6 10.6H2z" />
          <path d="M8 6.6v3M8 11.3v.2" />
        </svg>
      );
    case 'TIMEOUT':
      return (
        <svg {...p}>
          <path d="M4 2.5h8M4 13.5h8M4.8 2.5c0 3 3.2 3.2 3.2 5.5S4.8 10.5 4.8 13.5M11.2 2.5c0 3-3.2 3.2-3.2 5.5s3.2 2.5 3.2 5.5" />
        </svg>
      );
    case 'KICK':
      return (
        <svg {...p}>
          <path d="M6 2.5H3.5v11H6M7.5 8h6M11 5.5L13.5 8 11 10.5" />
        </svg>
      );
    case 'BAN':
      return (
        <svg {...p}>
          <circle cx="8" cy="8" r="5.6" />
          <path d="M4 12L12 4" />
        </svg>
      );
    case 'DELETE_MESSAGE':
      return (
        <svg {...p}>
          <rect x="2.5" y="3.5" width="11" height="7.5" rx="1.5" />
          <path d="M5.5 14l1.2-3M5 7.2h6" />
        </svg>
      );
    case 'REPORT':
      return (
        <svg {...p}>
          <path d="M4 14V2.5M4 3h7.5l-1.4 2.6L11.5 8H4" />
        </svg>
      );
  }
}
