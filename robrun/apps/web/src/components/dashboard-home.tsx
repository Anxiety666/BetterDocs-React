'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { Countdown, RESPONSE_LABEL, formatParis, type Response } from './event-shared';
import type { IconName } from './icons';
import { HeroArt } from './ui/hero';

const RESPONSES: Response[] = ['PRESENT', 'MAYBE', 'ABSENT'];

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

/** Réponse rapide à une opération, depuis l'accueil : même route, mêmes contrôles (droit, places, clôture) que la page Opérations. */
function QuickRespond({ eventId, mine, full, csrf }: { eventId: string; mine: Response | null; full: boolean; csrf: string }) {
  const fb = useFeedback();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<Response | null>(mine);
  async function answer(response: Response) {
    setBusy(true);
    const r = await api(`/api/events/${eventId}/respond`, csrf, { method: 'POST', json: { response } });
    setBusy(false);
    if (r.ok) {
      setCurrent(response);
      fb.success(`Réponse enregistrée : ${RESPONSE_LABEL[response].toLowerCase()}.`);
      router.refresh();
    } else fb.error(r.message);
  }
  return (
    <div role="group" aria-label="Votre réponse" className="grid grid-cols-3 gap-2">
      {RESPONSES.map((k) => (
        <button
          key={k}
          type="button"
          disabled={busy || (k === 'PRESENT' && full && current !== 'PRESENT')}
          aria-pressed={current === k}
          className={`btn !min-h-11 justify-center ${current === k ? 'btn-primary' : ''}`}
          onClick={() => void answer(k)}
        >
          {RESPONSE_LABEL[k]}
        </button>
      ))}
    </div>
  );
}

/**
 * Cœur du quartier général : accueil personnalisé et prochain rendez-vous (départ collectif ou opération) avec compte à rebours.
 * Sur téléphone, le rendez-vous passe AVANT toute décoration et se répond en un geste ; le motif n'existe qu'à partir de sm
 * et ne passe jamais sous un texte. Tout est calculé côté serveur à partir des droits ACTUELS ; rien n'est affiché sans droit.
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
  csrf,
  canRespond,
}: {
  name: string;
  session: { name: string; serverName: string } | null;
  next: NextEvent[];
  canSeeEvents: boolean;
  departure: NextDeparture | null;
  canPlanDeparture: boolean;
  serverNow: string;
  canExplore: boolean;
  csrf: string;
  canRespond: boolean;
}) {
  const first = next[0];
  // Évènement mis en avant : le départ collectif s'il existe (c'est aussi une opération), sinon la prochaine opération.
  const featuredEvent = departure ? (next.find((e) => e.id === departure.eventId) ?? null) : (first ?? null);
  const others = next.filter((e) => e.id !== featuredEvent?.id).slice(0, 2);
  const featured = departure
    ? {
        kind: 'Prochain départ collectif',
        title: formatParis(departure.startsAt),
        startsAt: departure.startsAt,
        meta: `Serveur : ${departure.serverName ?? 'à déterminer'} · ${departure.regionLabel} · heure de Paris`,
        note: `${departure.present} présent${departure.present > 1 ? 's' : ''} · ${departure.maybe} incertain${departure.maybe > 1 ? 's' : ''} · ${departure.absent} absent${departure.absent > 1 ? 's' : ''}`,
      }
    : first
      ? {
          kind: 'Prochaine opération',
          title: first.title,
          startsAt: first.startsAt,
          meta: `${formatParis(first.startsAt)} · heure de Paris`,
          note: `${first.present} présent${first.present > 1 ? 's' : ''}${first.capacity !== null ? ` sur ${first.capacity} places` : ''}`,
        }
      : null;
  const quick = featuredEvent && featuredEvent.canRespond && canRespond ? featuredEvent : null;

  return (
    <section className="hero px-4 py-4 sm:px-8 sm:py-9" aria-label="Quartier général" data-u="home">
      <div aria-hidden="true">
        <HeroArt id="home" />
      </div>
      <div className="grid gap-3 sm:gap-8 lg:grid-cols-[1fr_minmax(0,30rem)] lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="display text-3xl sm:text-6xl">
              Bonjour <span className="u-text">{name}</span>
            </h1>
          </div>
          {session && (
            <p className="mt-2 flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm text-dim" aria-label="Session de jeu active">
              <span className="chip !bg-ok/15 !text-ok">
                <span className="size-1.5 rounded-full bg-ok" aria-hidden="true" />
                Session active
              </span>
              <span className="truncate">
                {session.name} · {session.serverName}
              </span>
            </p>
          )}
          <p className="mt-3 hidden max-w-md text-pretty text-base text-dim sm:block">
            {featured
              ? 'Le prochain rendez-vous du clan, puis tout ce qu’il y a à lire, apprendre et préparer.'
              : 'Voici ce qu’il y a à lire, apprendre et préparer aujourd’hui.'}
          </p>
          {canExplore && (
            <div className="mt-5 hidden flex-wrap gap-2 sm:flex">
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
          <div className="da-board da-brackets min-w-0 p-4 sm:p-8" aria-labelledby="dh-next">
            {featured ? (
              <>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  <div className="min-w-0">
                    <p className="da-label">{featured.kind.toUpperCase()}</p>
                    <h2 id="dh-next" className="display mt-1 text-xl sm:text-4xl">
                      {featured.title}
                    </h2>
                  </div>
                  {/* Téléphone : compte à rebours sobre (la carte ne doit pas dominer l'écran) ; grand format dès la tablette. */}
                  <div className="shrink-0 sm:hidden">
                    <Countdown startsAt={featured.startsAt} serverNow={serverNow} />
                  </div>
                  <div className="hidden shrink-0 sm:block sm:pt-0.5">
                    <Countdown startsAt={featured.startsAt} serverNow={serverNow} large />
                  </div>
                </div>
                <p className="mt-1.5 text-sm text-dim sm:mt-2 sm:text-base">{featured.meta}</p>
                <p className="mt-1 text-sm tabular-nums text-fg/80 sm:mt-2 sm:text-base">
                  {featured.note}
                  {quick && !quick.myResponse && ' · vous n’avez pas encore répondu'}
                </p>
                {departure?.message && <p className="mt-2 text-sm">{departure.message}</p>}
                {quick && (
                  <div className="mt-3 sm:mt-4">
                    <QuickRespond
                      key={quick.id}
                      eventId={quick.id}
                      mine={quick.myResponse}
                      full={quick.capacity !== null && quick.present >= quick.capacity}
                      csrf={csrf}
                    />
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <Link href="/operations" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                    {quick ? 'Détails et participants' : 'Voir les détails'}
                  </Link>
                  <Link
                    href="/commandement?vue=preparation"
                    className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                  >
                    Ma préparation
                  </Link>
                  {quick && (
                    <Link
                      href={`/commandement/operations/${quick.id}`}
                      className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                    >
                      Briefing et équipe
                    </Link>
                  )}
                  {departure && canPlanDeparture && (
                    <Link href="/admin/depart-collectif" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                      Gérer le départ
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-medium u-text">Opérations</p>
                <h2 id="dh-next" className="display mt-1 text-lg sm:text-2xl">
                  Aucune opération prévue
                </h2>
                <p className="mt-2 hidden text-sm text-dim sm:block">
                  Dès qu’un organisateur en crée une, elle apparaît ici avec son compte à rebours.
                </p>
                <Link href="/commandement?vue=calendrier" className="btn mt-3 !min-h-11 sm:mt-4">
                  Voir le calendrier
                </Link>
              </>
            )}
            {others.length > 0 && (
              <ul className="mt-2 space-y-1 border-t border-white/10 pt-2 text-sm sm:mt-3 [&>li:nth-child(n+2)]:hidden sm:[&>li:nth-child(n+2)]:flex">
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
