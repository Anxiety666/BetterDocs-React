'use client';

import Link from 'next/link';
import { Countdown, RESPONSE_LABEL, formatParis, type Response } from './event-shared';
import { Icon, type IconName } from './icons';

export interface NextEvent {
  id: string;
  title: string;
  startsAt: string;
  objective: string;
  capacity: number | null;
  present: number;
  myResponse: Response | null;
  canRespond: boolean;
}
export interface NextDeparture {
  eventId: string;
  startsAt: string;
  serverName: string | null;
  regionLabel: string;
  message: string;
  present: number;
  maybe: number;
  absent: number;
}
export interface Shortcut {
  href: string;
  label: string;
  description: string;
  icon: IconName;
}

/**
 * En-tête personnalisé du tableau de bord : prochaine opération (avec compte à rebours), ce qu'il y a à faire, raccourcis vers les pages
 * ouvertes par les rôles du membre. Tout est calculé côté serveur à partir des droits ACTUELS ; rien n'est affiché sans droit.
 */
export function DashboardHome({
  next,
  canSeeEvents,
  departure,
  canPlanDeparture,
  serverNow,
  shortcuts,
  adminShortcuts,
}: {
  next: NextEvent[];
  /** Sans `events.view`, aucune carte « opérations » (pas d'état vide trompeur). */
  canSeeEvents: boolean;
  /** Prochain départ collectif du clan (planification : aucun Wipe n'est lancé par cette carte). */
  departure: NextDeparture | null;
  canPlanDeparture: boolean;
  serverNow: string;
  shortcuts: Shortcut[];
  adminShortcuts: Shortcut[];
}) {
  const first = next[0];
  const others = next.slice(1, 3);
  return (
    <div className="space-y-6">
      {departure && (
        <section className="card overflow-hidden" aria-labelledby="dh-departure">
          <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="eyebrow">Prochain départ collectif</p>
              <h2 id="dh-departure" className="mt-1 text-2xl font-display font-medium">
                {formatParis(departure.startsAt)}
              </h2>
              <p className="mt-1 text-sm text-dim">
                Serveur : {departure.serverName ?? 'À déterminer'} · {departure.regionLabel} · heure de Paris
              </p>
              {departure.message && <p className="mt-3 max-w-xl text-sm">{departure.message}</p>}
              <p className="mt-3 text-sm tabular-nums text-dim">
                {departure.present} présent{departure.present > 1 ? 's' : ''} · {departure.maybe} incertain{departure.maybe > 1 ? 's' : ''}{' '}
                · {departure.absent} absent{departure.absent > 1 ? 's' : ''}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/operations" className="btn btn-primary">
                  Répondre ou voir les réponses
                </Link>
                {canPlanDeparture && (
                  <Link href="/admin/depart-collectif" className="btn">
                    Gérer le départ
                  </Link>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 px-6 py-5 text-center md:min-w-56">
              <p className="label">Départ dans</p>
              <div className="mt-1">
                <Countdown startsAt={departure.startsAt} serverNow={serverNow} large />
              </div>
            </div>
          </div>
        </section>
      )}
      {!canSeeEvents ? null : first ? (
        <section className="card overflow-hidden" aria-labelledby="dh-next">
          <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="eyebrow">Prochaine opération</p>
              <h2 id="dh-next" className="mt-1 text-2xl font-display font-medium">
                {first.title}
              </h2>
              <p className="mt-1 text-sm text-dim">{formatParis(first.startsAt)} (heure de Paris)</p>
              {first.objective && <p className="mt-3 max-w-xl text-sm">{first.objective}</p>}
              <p className="mt-3 text-sm tabular-nums text-dim">
                {first.present} présent{first.present > 1 ? 's' : ''}
                {first.capacity !== null && ` sur ${first.capacity} places`}
                {first.myResponse
                  ? ` · Votre réponse : ${RESPONSE_LABEL[first.myResponse].toLowerCase()}`
                  : first.canRespond
                    ? ' · Vous n’avez pas encore répondu'
                    : ''}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/operations" className={`btn ${first.canRespond && !first.myResponse ? 'btn-primary' : ''}`}>
                  {first.canRespond ? (first.myResponse ? 'Voir ou changer ma réponse' : 'Répondre maintenant') : 'Voir les détails'}
                </Link>
              </div>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 px-6 py-5 text-center md:min-w-56">
              <p className="label">Départ dans</p>
              <div className="mt-1">
                <Countdown startsAt={first.startsAt} serverNow={serverNow} large />
              </div>
            </div>
          </div>
          {others.length > 0 && (
            <ul className="divide-y divide-line border-t border-line text-sm">
              {others.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
                  <span>
                    <span className="font-medium">{e.title}</span>
                    <span className="text-dim"> · {formatParis(e.startsAt)}</span>
                  </span>
                  <Countdown startsAt={e.startsAt} serverNow={serverNow} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="card p-6" aria-labelledby="dh-none">
          <p className="eyebrow">Opérations</p>
          <h2 id="dh-none" className="mt-1 text-lg font-display font-medium">
            Aucune opération prévue pour le moment
          </h2>
          <p className="mt-1 text-sm text-dim">Dès qu’un organisateur en crée une, elle apparaît ici avec un compte à rebours.</p>
        </section>
      )}

      {shortcuts.length > 0 && (
        <section aria-labelledby="dh-short" className="space-y-3">
          <h2 id="dh-short" className="text-lg font-display font-medium">
            Vos raccourcis
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shortcuts.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className="card flex h-full gap-3 p-4 transition-colors hover:border-line-strong">
                  <Icon name={s.icon} className="mt-0.5 size-[18px] shrink-0 text-signal" />
                  <span>
                    <span className="block text-sm font-medium">{s.label}</span>
                    <span className="mt-0.5 block text-sm text-dim">{s.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {adminShortcuts.length > 0 && (
        <section aria-labelledby="dh-admin" className="space-y-3">
          <h2 id="dh-admin" className="text-lg font-display font-medium">
            Pour les responsables
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {adminShortcuts.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className="card flex h-full gap-3 p-4 transition-colors hover:border-line-strong">
                  <Icon name={s.icon} className="mt-0.5 size-[18px] shrink-0 text-signal" />
                  <span>
                    <span className="block text-sm font-medium">{s.label}</span>
                    <span className="mt-0.5 block text-sm text-dim">{s.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
