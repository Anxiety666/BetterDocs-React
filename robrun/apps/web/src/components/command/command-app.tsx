'use client';

import Link from 'next/link';
import { GameIcon } from '@/components/ui/game-icon';
import { ScrollRail } from '@/components/ui/scroll-rail';
import { COMMAND_ICON, UNIVERSE_ICON } from '@/lib/premium-art';
import { useState } from 'react';
import { CommandCalendar } from './command-calendar';
import { CommandPrep } from './command-prep';
import { CommandAvailability } from './command-availability';
import { CommandMissions } from './command-missions';
import { CommandSquads } from './command-squads';
import { CommandWipe } from './command-wipe';
import { Countdown, OpLink, ReadinessPill, TABS, fmtDay, fmtTime, useNow, type Card, type Overview, type TabId } from './command-shared';

export interface CommandAppProps {
  initial: Overview;
  csrfToken: string;
  initialTab: string | undefined;
  canManage: boolean;
  canRespond: boolean;
  canCreate: boolean;
}

/** Icône d'onglet (cosmétique) : seules les sections qui ont une illustration dédiée en portent une. */
const COMMAND_TAB_ICON: Partial<Record<TabId, string>> = {
  centre: UNIVERSE_ICON.command ?? undefined,
  escouades: COMMAND_ICON.squads,
  missions: COMMAND_ICON.missions,
  wipe: COMMAND_ICON.wipe,
  calendrier: COMMAND_ICON.operations,
};

export function CommandApp(props: CommandAppProps) {
  const tab: TabId = TABS.find((t) => t.id === props.initialTab)?.id ?? 'centre';
  return (
    <div className="space-y-5">
      <ScrollRail label="Sections du COMMAND CENTER" className="cc-tabs">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === 'centre' ? '/commandement' : `/commandement?vue=${t.id}`}
            className="cc-tab"
            aria-current={t.id === tab ? 'page' : undefined}
          >
            {COMMAND_TAB_ICON[t.id] && <GameIcon id={COMMAND_TAB_ICON[t.id]!} size={24} className="cc-tab-icon" />}
            {t.label}
          </Link>
        ))}
      </ScrollRail>
      {tab === 'centre' && <Hub {...props} />}
      {tab === 'preparation' && <CommandPrep csrfToken={props.csrfToken} canRespond={props.canRespond} />}
      {tab === 'calendrier' && <CommandCalendar canCreate={props.canCreate} />}
      {tab === 'disponibilites' && (
        <CommandAvailability csrfToken={props.csrfToken} canRespond={props.canRespond} canManage={props.canManage} />
      )}
      {tab === 'escouades' && <CommandSquads csrfToken={props.csrfToken} canManage={props.canManage} />}
      {tab === 'missions' && <CommandMissions csrfToken={props.csrfToken} canManage={props.canManage} />}
      {tab === 'wipe' && <CommandWipe />}
    </div>
  );
}

function Hub({ initial, canManage, canCreate }: CommandAppProps) {
  const now = useNow(initial.now);
  const [ops] = useState<Card[]>(initial.operations);
  const next = ops.find((o) => new Date(o.endsAt).getTime() > (now || new Date(initial.now).getTime()));
  const rest = ops.filter((o) => o !== next);
  return (
    <div className="space-y-5">
      <section className="cc-deck p-5 sm:p-7" aria-labelledby="cc-next">
        {next ? (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
            <div className="space-y-3">
              <p className="cc-label" id="cc-next">
                {next.inProgress ? 'Opération en cours' : 'Prochaine opération'}
              </p>
              <h2 className="display text-2xl leading-tight sm:text-4xl">
                <OpLink id={next.id} className="hover:text-[var(--u)]">
                  {next.title}
                </OpLink>
              </h2>
              <p className="text-sm text-dim">
                {next.kindLabel} · {fmtDay(next.startsAt)} à {fmtTime(next.startsAt)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <ReadinessPill r={next.readiness} />
                {next.lifecycleLabel && <span className="cc-pill">{next.lifecycleLabel}</span>}
                <span className="cc-pill">
                  {next.present} inscrit{next.present > 1 ? 's' : ''}
                  {next.capacity ? ` / ${next.capacity}` : ''}
                </span>
                {next.myResponse === 'PRESENT' && (
                  <span className="cc-pill" data-tone="ready">
                    Vous êtes inscrit
                  </span>
                )}
              </div>
            </div>
            <div className="space-y-3 lg:text-right">
              <p className="text-xs text-dim">{next.inProgress ? 'Commencée' : 'Départ'}</p>
              <Countdown to={next.startsAt} now={now} />
              <div>
                <OpLink id={next.id} className="btn">
                  Ouvrir le briefing
                </OpLink>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="cc-label">Aucune opération planifiée</p>
            <h2 className="display text-2xl sm:text-3xl">Le tableau est vide pour l’instant</h2>
            <p className="max-w-prose text-sm text-dim">
              {canCreate
                ? 'Planifiez une opération depuis « Opérations » : elle apparaîtra ici avec son compte à rebours, son état de préparation et ses inscrits.'
                : 'Dès qu’un responsable planifie une opération, elle apparaît ici. En attendant, déclarez vos disponibilités pour aider à choisir un bon créneau.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {canCreate && (
                <Link href="/commandement/nouvelle" className="btn">
                  Planifier une opération
                </Link>
              )}
              <Link href="/commandement?vue=disponibilites" className="btn-quiet btn">
                Déclarer mes disponibilités
              </Link>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="cc-ops" className="space-y-3">
          <h2 id="cc-ops" className="sec-title">
            À venir
          </h2>
          {rest.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">
              Pas d’autre opération dans les trois prochaines semaines.
            </p>
          ) : (
            <ol className="cc-spine">
              {rest.map((o) => (
                <li key={o.id}>
                  <OpLink id={o.id} className="cc-op" state={o.readiness?.state} live={o.inProgress}>
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="font-medium">{o.title}</span>
                      <span className="text-xs text-dim">
                        {o.kindLabel} · {fmtDay(o.startsAt)}, {fmtTime(o.startsAt)}
                      </span>
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-2">
                      <ReadinessPill r={o.readiness} />
                      <span className="cc-pill">
                        {o.present}
                        {o.capacity ? ` / ${o.capacity}` : ''} inscrit{o.present > 1 ? 's' : ''}
                      </span>
                      {o.myResponse === 'PRESENT' && (
                        <span className="cc-pill" data-tone="ready">
                          Inscrit
                        </span>
                      )}
                    </span>
                  </OpLink>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-5">
          {canManage && (
            <section aria-labelledby="cc-dec" className="card space-y-2 p-4">
              <h2 id="cc-dec" className="sec-title">
                À décider
              </h2>
              {initial.decisions.length === 0 ? (
                <p className="text-sm text-dim">Rien ne demande votre intervention.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {initial.decisions.map((d, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--u)]" aria-hidden="true" />
                      {d.eventId ? (
                        <OpLink id={d.eventId} className="hover:text-[var(--u)]">
                          {d.label}
                        </OpLink>
                      ) : (
                        <Link href="/commandement?vue=missions" className="hover:text-[var(--u)]">
                          {d.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {initial.declaredMembers !== null && (
                <p className="border-t border-line pt-2 text-xs text-dim">
                  {initial.declaredMembers} membre{initial.declaredMembers > 1 ? 's ont' : ' a'} déclaré des créneaux habituels.
                </p>
              )}
            </section>
          )}

          <section aria-labelledby="cc-miss" className="card space-y-2 p-4">
            <h2 id="cc-miss" className="sec-title">
              Mes missions
            </h2>
            {initial.myMissions.length === 0 ? (
              <p className="text-sm text-dim">Aucune mission ne vous est confiée.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {initial.myMissions.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{m.title}</span>
                    {m.overdue ? (
                      <span className="cc-pill" data-tone="low">
                        En retard
                      </span>
                    ) : (
                      <span className="cc-pill">{m.priority === 'URGENT' ? 'Urgente' : m.priority === 'HIGH' ? 'Haute' : 'À faire'}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Link href="/commandement?vue=missions" className="btn-quiet btn !py-1.5 text-sm">
              Toutes les missions
            </Link>
          </section>

          <section aria-labelledby="cc-wipe" className="card space-y-2 p-4">
            <h2 id="cc-wipe" className="sec-title">
              Prochain Wipe
            </h2>
            {initial.nextWipe ? (
              <>
                <p className="text-sm">
                  {fmtDay(initial.nextWipe.startsAt)} à {fmtTime(initial.nextWipe.startsAt)}
                  <br />
                  <span className="text-dim">
                    {initial.nextWipe.serverName ?? 'Serveur à déterminer'} · {initial.nextWipe.present} inscrit
                    {initial.nextWipe.present > 1 ? 's' : ''}
                  </span>
                </p>
                <Link href="/commandement?vue=wipe" className="btn-quiet btn !py-1.5 text-sm">
                  Préparer le départ
                </Link>
              </>
            ) : (
              <p className="text-sm text-dim">Aucun départ collectif n’est planifié.</p>
            )}
          </section>

          {initial.myDeclared.weekly === 0 && (
            <section className="card space-y-2 border-[var(--u-line)] p-4" aria-labelledby="cc-av">
              <h2 id="cc-av" className="sec-title">
                Vos disponibilités
              </h2>
              <p className="text-sm text-dim">
                Indiquez quand vous jouez d’habitude : les responsables choisissent ainsi de meilleurs créneaux. Facultatif, et jamais
                déduit de Discord.
              </p>
              <Link href="/commandement?vue=disponibilites" className="btn !py-1.5 text-sm">
                Les renseigner
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
