/**
 * Navigation clavier d'une rangée d'onglets (motif ARIA « tabs » : flèches, Début, Fin, avec retour à la boucle).
 * Retourne l'index de l'onglet à ouvrir, ou `null` si la touche n'est pas gérée.
 */
export function tabIndexForKey(ev: { key: string }, current: number, count: number): number | null {
  if (ev.key === 'Home') return 0;
  if (ev.key === 'End') return count - 1;
  if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') return (current + 1) % count;
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') return (current - 1 + count) % count;
  return null;
}
