/** Chemin de retour accepté depuis une fiche : uniquement une recherche de l'encyclopédie (jamais une URL externe ni une autre page). */
export const fromParam = (from: string | undefined): string | undefined =>
  from && /^\/encyclopedie\/recherche(\?[A-Za-z0-9_=&%.\-+]{0,300})?$/.test(from) ? from : undefined;
