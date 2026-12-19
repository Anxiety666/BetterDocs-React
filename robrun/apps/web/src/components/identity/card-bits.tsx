'use client';

import { DEFAULT_CARD, type CardLite, type CardMap } from '@robrun/core/src/identity/view';
import { levelEmblemId } from '@robrun/core/src/progression/curve';
import { GameIcon } from '@/components/ui/game-icon';
import { FramedAvatar } from './player-card';

/**
 * Éléments de carte de joueur pour les LISTES (phase 13.5.1) : avatar encadré + emblème de niveau + titre équipé. Les données viennent
 * du serveur (`cardsFor`), déjà filtrées selon la visibilité et la règle financière ; un membre sans carte reçoit la carte neutre.
 */
export function cardOf(cards: CardMap | undefined, userId: string): CardLite | null {
  return cards?.[userId] ?? null;
}

export function CardAvatar({ card, name, src, size = 40 }: { card: CardLite | null; name: string; src?: string | null; size?: number }) {
  const c = card ?? DEFAULT_CARD();
  return <FramedAvatar src={src ?? card?.avatarUrl ?? ''} name={name} size={size} frame={c.frame} />;
}

/** Emblème de palier + niveau, teinté par l'accent choisi (uniquement si la carte est visible). */
export function LevelTag({ card, level }: { card: CardLite | null; level: number }) {
  return (
    <span className="inline-flex items-center gap-1 align-middle" style={card ? { color: card.accent.tint } : undefined}>
      {card && <GameIcon id={levelEmblemId(card.bandIndex)} size={16} />}
      <span className="tabular-nums">Niveau {card && card.level > 0 ? card.level : level}</span>
    </span>
  );
}
