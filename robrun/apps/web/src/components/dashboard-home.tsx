'use client';

import Link from 'next/link';
import { Countdown, RESPONSE_LABEL, formatParis, type Response } from './event-shared';
import type { IconName } from './icons';
import { HeroArt } from './ui/hero';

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
 * Cœur du quartier général : accueil personnalisé et prochain rendez-vous (départ collectif ou opération) avec compte à rebours.
 * Tout est calculé côté serveur à partir des droits ACTUELS ; rien n'est affiché sans droit.
 */
export function DashboardHero({
  name,
  session,
  next,
  canSeeEvents,
  departure,
  canPlanDeparture,
  serverNow,
  canExplore,
}: {
  name: string;
  session: { name: string; serverName: string } | null;
  next: NextEvent[];
  canSeeEvents: boolean;
  departure: NextDeparture | null;
  canPlanDeparture: boolean;
  serverNow: string;
  canExplore: boolean;
}) {
  const first = next[0];
  const others = next.slice(departure ? 0 : 1, 3);
  // Le rendez-vous mis en avant : le départ collectif s'il existe, sinon la prochaine opération.
  const featured = departure
    ? {
        kind: 'Prochain départ collectif',
        title: formatParis(departure.startsAt),
        startsAt: departure.startsAt,
        meta: `Serveur : ${departure.serverName ?? 'à déterminer'} · ${departure.regionLabel} · heure de Paris`,
        note: `${departure.present} présent${departure.present > 1 ? 's' : ''} · ${departure.maybe} incertain${departure.maybe > 1 ? 's' : ''} · ${departure.absent} absent${departure.absent > 1 ? 's' : ''}`,
        cta: 'Répondre ou voir les réponses',
        primary: true,
      }
    : first
      ? {
          kind: 'Prochaine opération',
          title: first.title,
          startsAt: first.startsAt,
          meta: `${formatParis(first.startsAt)} · heure de Paris`,
          note: `${first.present} présent${first.present > 1 ? 's' : ''}${first.capacity !== null ? ` sur ${first.capacity} places` : ''}${
            first.myResponse
              ? ` · votre réponse : ${RESPONSE_LABEL[first.myResponse].toLowerCase()}`
              : first.canRespond
                ? ' · vous n’avez pas encore répondu'
                : ''
          }`,
          cta: first.canRespond ? (first.myResponse ? 'Voir ou changer ma réponse' : 'Répondre maintenant') : 'Voir les détails',
          primary: first.canRespond && !first.myResponse,
        }
      : null;

  return (
    <section className="hero px-5 py-7 sm:px-8 sm:py-10" aria-label="Quartier général" data-u="home">
      <HeroArt id="home" />
      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div>
          <p className="chip chip-u">Quartier général</p>
          <h1 className="display mt-3 text-4xl sm:text-6xl">
            Bonjour <span className="u-text">{name}</span>
          </h1>
          <p className="mt-3 hidden max-w-md text-pretty text-base text-dim sm:block">
            {featured
              ? 'Le prochain rendez-vous du clan, puis tout ce qu’il y a à lire, apprendre et préparer.'
              : 'Voici ce qu’il y a à lire, apprendre et préparer aujourd’hui.'}
          </p>
          {session && (
            <p
              className="mt-4 inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm text-dim"
              aria-label="Session de jeu active"
            >
              <span className="chip !bg-ok/15 !text-ok">
                <span className="size-1.5 rounded-full bg-ok" aria-hidden="true" />
                Session active
              </span>
              <span className="truncate">
                {session.name} · {session.serverName}
              </span>
            </p>
          )}
          {canExplore && (
            <div className="mt-5 flex flex-wrap gap-2 sm:mt-6">
              <Link href="/zobium-intelligence" className="btn btn-primary !min-h-11">
                Poser une question
              </Link>
              <Link href="/encyclopedie" className="btn !min-h-11">
                Parcourir l’encyclopédie
              </Link>
            </div>
          )}
        </div>

        {canSeeEvents && (
          <div
            className="rounded-2xl bg-black/35 p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.07)] backdrop-blur-sm sm:p-6"
            aria-labelledby="dh-next"
          >
            {featured ? (
              <>
                <p className="text-sm font-medium u-text">{featured.kind}</p>
                <h2 id="dh-next" className="display mt-1 text-2xl sm:text-3xl">
                  {featured.title}
                </h2>
                <p className="mt-1 text-sm text-dim">{featured.meta}</p>
                <div className="mt-4">
                  <Countdown startsAt={featured.startsAt} serverNow={serverNow} large />
                </div>
                <p className="mt-3 text-sm tabular-nums text-dim">{featured.note}</p>
                {departure?.message && <p className="mt-2 text-sm">{departure.message}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/operations" className={`btn !min-h-11 ${featured.primary ? 'btn-primary' : ''}`}>
                    {featured.cta}
                  </Link>
                  {departure && canPlanDeparture && (
                    <Link href="/admin/depart-collectif" className="btn !min-h-11">
                      Gérer le départ
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-medium u-text">Opérations</p>
                <h2 id="dh-next" className="display mt-1 text-2xl">
                  Aucune opération prévue
                </h2>
                <p className="mt-2 text-sm text-dim">Dès qu’un organisateur en crée une, elle apparaît ici avec son compte à rebours.</p>
                <Link href="/operations" className="btn mt-4 !min-h-11">
                  Voir le calendrier
                </Link>
              </>
            )}
            {others.length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-white/10 pt-3 text-sm">
                {others.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{e.title}</span>
                      <span className="text-dim"> · {formatParis(e.startsAt)}</span>
                    </span>
                    <Countdown startsAt={e.startsAt} serverNow={serverNow} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
