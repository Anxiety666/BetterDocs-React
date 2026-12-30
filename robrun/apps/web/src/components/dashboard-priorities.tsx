import Link from 'next/link';

export interface PriorityAction {
  href: string;
  label: string;
  hint: string;
}

/**
 * Bandeau « Priorités » de l'accueil des responsables : l'état de santé en une ligne (rien de technique quand tout fonctionne)
 * et les quelques actions courantes autorisées. Les actions sont choisies côté serveur d'après les droits ACTUELS.
 */
export function DashboardPriorities({
  title,
  health,
  alertCount,
  actions,
}: {
  title: string;
  /** `null` = l'état de santé n'est pas visible avec les droits de ce membre. */
  health: 'ok' | 'attention' | null;
  alertCount: number;
  actions: PriorityAction[];
}) {
  if (health === null && actions.length === 0) return null;
  return (
    <section aria-labelledby="dh-prio" className="space-y-3" data-u="admin">
      <h2 id="dh-prio" className="sec-title">
        {title}
      </h2>
      {health !== null && (
        <p className={`flex items-center gap-2 text-sm ${health === 'ok' ? 'text-ok' : 'text-gold'}`}>
          <span aria-hidden="true">{health === 'ok' ? '●' : '▲'}</span>
          {health === 'ok'
            ? 'Site, bot et automatisations : tout fonctionne.'
            : `${alertCount} point${alertCount > 1 ? 's' : ''} à traiter, détaillé${alertCount > 1 ? 's' : ''} ci-dessous.`}
        </p>
      )}
      {actions.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Actions fréquentes">
          {actions.map((a) => (
            <li key={a.href}>
              <Link href={a.href} className="card flex h-full min-h-16 flex-col justify-center px-4 py-3 hover:border-line-strong">
                <span className="font-medium">{a.label}</span>
                <span className="text-sm text-dim">{a.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
