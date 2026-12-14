import Link from 'next/link';

export type FinanceTopic = 'contributions' | 'ranking' | 'finances' | 'bank' | 'flows' | 'balance';

const TOPICS: { id: FinanceTopic; title: string; text: string; href?: string; where?: string }[] = [
  {
    id: 'contributions',
    title: 'Contributions individuelles',
    text: 'Ce qu’un joueur a rapporté au clan, et ce que le clan a dépensé pour lui. Chaque ligne est saisie par un responsable (sur le site ou avec les commandes /rapporte et /depense sur Discord).',
    href: '/profil',
    where: 'Visible sur la fiche d’un joueur',
  },
  {
    id: 'ranking',
    title: 'Classement de rentabilité',
    text: 'Classe les joueurs selon leur rentabilité : argent rapporté divisé par argent dépensé pour eux. Plus le ratio est élevé, plus le joueur rapporte par rapport à ce qu’il coûte.',
    href: '/classement',
    where: 'Page « Classement des joueurs »',
  },
  {
    id: 'finances',
    title: 'Finances du clan',
    text: 'Le bilan de toutes les contributions et dépenses saisies, joueurs confondus : total rapporté, total dépensé, bilan net. Ce n’est pas le contenu de la caisse du clan.',
    href: '/finances',
    where: 'Page « Finances du clan »',
  },
  {
    id: 'bank',
    title: 'Banque et trésorerie',
    text: 'Le suivi de la caisse commune du clan : les recettes (argent qui entre) et les décaissements (argent qui sort), saisis par les responsables à partir d’un solde de départ constaté en jeu.',
    href: '/banque',
    where: 'Page « Banque et trésorerie »',
  },
  {
    id: 'flows',
    title: 'Revenus et dépenses',
    text: 'Un revenu est de l’argent qui entre, une dépense est de l’argent qui sort. Pour un joueur on parle de « rapporté » et de « dépensé » ; pour la banque, de « recettes » et de « décaissements ».',
  },
  {
    id: 'balance',
    title: 'Solde calculé sur le site',
    text: 'Le solde de la banque est un calcul : solde de départ + recettes − décaissements saisis sur le site. Ce n’est pas le solde réel du jeu. En cas d’écart, un responsable fait un rapprochement avec ce qui est constaté en jeu.',
  },
];

/**
 * Explication « quelle page montre quoi ? » des six notions financières. Texte seulement : aucune règle de calcul n'est modifiée ni
 * recalculée ici. `current` met en évidence la notion de la page affichée ; `compact` en fait un bloc repliable en haut de page.
 */
export function FinanceGuide({ current, compact = false }: { current?: FinanceTopic; compact?: boolean }) {
  const list = (
    <dl className="grid gap-3 sm:grid-cols-2">
      {TOPICS.map((t) => (
        <div
          key={t.id}
          className={`rounded-lg border p-3 ${t.id === current ? 'border-crimson/60 bg-crimson/10' : 'border-line bg-panel-2'}`}
          {...(t.id === current ? { 'aria-current': 'true' as const } : {})}
        >
          <dt className="text-sm font-medium">
            {t.href ? (
              <Link
                href={t.href}
                className="inline-flex min-h-11 items-center underline decoration-line-strong underline-offset-4 hover:text-signal lg:min-h-9"
              >
                {t.title}
              </Link>
            ) : (
              t.title
            )}
            {t.id === current && <span className="ml-2 text-xs text-signal">Vous êtes ici</span>}
          </dt>
          <dd className="mt-1 text-sm leading-relaxed text-dim">{t.text}</dd>
        </div>
      ))}
    </dl>
  );
  if (!compact) return list;
  return (
    <details className="card group px-4 py-1">
      <summary className="flex py-3 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span>Comprendre les chiffres : quelle page montre quoi ?</span>
        <span className="text-xs text-dim group-open:hidden">Afficher</span>
        <span className="hidden text-xs text-dim group-open:inline">Masquer</span>
      </summary>
      <div className="mt-4">{list}</div>
      <p className="mt-3 text-xs text-dim">Tous les montants sont de l’argent virtuel du jeu ROB RUN, jamais de l’argent réel.</p>
    </details>
  );
}
