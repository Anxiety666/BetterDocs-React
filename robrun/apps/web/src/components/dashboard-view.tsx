'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { auditLabel } from '@/lib/audit-labels';
import { formatDate } from '@/lib/format';
import { Icon } from './icons';
import { RoleChip } from './role-chip';
import { Empty, ErrorBox, Loading, Unavailable } from './ui/states';

type Block<T> = { status: 'ok'; data: T } | { status: 'empty' } | { status: 'unavailable' };
interface Dashboard {
  members: Block<{
    guildMembers: number;
    withProfile: number;
    neverConnected: number;
    newLast7Days: number;
    newLast30Days: number;
    joinDateUnknown: number;
    lastSyncAt: string | null;
  }> | null;
  roles: Block<{ roleId: string; name: string; color: number; members: number }[]> | null;
  events: Block<{ id: string; createdAt: string; action: string; category: string; actorName: string | null }[]> | null;
  bot: Block<{
    state: 'connected' | 'disconnected' | 'unknown';
    reason: string;
    lastHeartbeatAt: string | null;
    syncState: 'ok' | 'error' | 'unknown';
    lastSyncOkAt: string | null;
    lastSyncError: string | null;
  }> | null;
  announcements: Block<
    { id: string; title: string; importance: 'INFO' | 'IMPORTANT' | 'URGENT'; pinned: boolean; publishAt: string }[]
  > | null;
  welcome: { message: string | null; description: string | null } | null;
  generatedAt: string;
}

const BOT_LABEL = { connected: 'Connecté', disconnected: 'Déconnecté', unknown: 'Inconnu' } as const;
const BOT_STYLE = { connected: 'text-ok', disconnected: 'text-signal', unknown: 'text-gold' } as const;
const IMPORTANCE = { INFO: 'Information', IMPORTANT: 'Important', URGENT: 'Urgent' } as const;
const IMPORTANCE_STYLE = {
  INFO: 'border-line text-dim',
  IMPORTANT: 'border-gold/50 text-gold',
  URGENT: 'border-crimson/60 text-signal',
} as const;

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel-2 p-4">
      <p className="eyebrow">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value.toLocaleString('fr-FR')}</p>
      {hint && <p className="mt-1 text-xs text-dim">{hint}</p>}
    </div>
  );
}

/** Tableau de bord : chaque bloc reflète UNIQUEMENT des données réelles ; états chargement / erreur / indisponible / vide. */
export function DashboardView({ csrfToken }: { csrfToken: string }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const r = await api<Dashboard>('/api/dashboard', csrfToken);
    if (r.ok) setData(r.data);
    else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading label="Chargement du tableau de bord…" />;

  const nothing = !data.members && !data.roles && !data.events && !data.bot && !data.announcements;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {(data.welcome?.message ?? data.welcome?.description) && (
        <section className="card p-6 lg:col-span-3">
          {data.welcome.message && <p className="whitespace-pre-line text-lg">{data.welcome.message}</p>}
          {data.welcome.description && <p className="mt-2 whitespace-pre-line text-sm text-dim">{data.welcome.description}</p>}
        </section>
      )}

      {data.members && (
        <section className="card p-6 lg:col-span-2" aria-labelledby="d-membres">
          <h2 id="d-membres" className="eyebrow">
            Le clan en chiffres
          </h2>
          <div className="mt-4">
            {data.members.status === 'unavailable' && <Unavailable what="Membres" />}
            {data.members.status === 'empty' && (
              <Empty>Aucun membre n&apos;est encore synchronisé. Le bot enregistrera les membres à son prochain passage.</Empty>
            )}
            {data.members.status === 'ok' && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Stat label="Sur le serveur" value={data.members.data.guildMembers} />
                  <Stat label="Inscrits sur le site" value={data.members.data.withProfile} hint="Ont déjà ouvert une session" />
                  <Stat label="Jamais connectés" value={data.members.data.neverConnected} />
                  <Stat label="Nouveaux (7 jours)" value={data.members.data.newLast7Days} />
                  <Stat label="Nouveaux (30 jours)" value={data.members.data.newLast30Days} />
                </div>
                <p className="mt-3 text-xs text-dim">
                  Selon la dernière synchronisation
                  {data.members.data.lastSyncAt
                    ? ` (${formatDate(data.members.data.lastSyncAt)})`
                    : ' (aucune synchronisation réussie enregistrée)'}
                  .
                  {data.members.data.joinDateUnknown > 0 &&
                    ` ${data.members.data.joinDateUnknown} membre(s) sans date d'arrivée connue ne sont pas comptés parmi les nouveaux.`}
                </p>
              </>
            )}
          </div>
        </section>
      )}

      {data.bot && (
        <section className="card p-6" aria-labelledby="d-bot">
          <h2 id="d-bot" className="eyebrow">
            Bot Discord
          </h2>
          <div className="mt-4 space-y-3 text-sm">
            {data.bot.status === 'unavailable' && <Unavailable what="État du bot" />}
            {data.bot.status === 'ok' && (
              <>
                <p className={`flex items-center gap-2 text-xl font-semibold ${BOT_STYLE[data.bot.data.state]}`}>
                  <Icon name="bot" className="size-5" /> {BOT_LABEL[data.bot.data.state]}
                </p>
                <p className="text-dim">
                  {data.bot.data.state === 'unknown'
                    ? data.bot.data.lastHeartbeatAt
                      ? `Aucun signal récent (dernier : ${formatDate(data.bot.data.lastHeartbeatAt)}).`
                      : 'Le bot ne s’est jamais manifesté.'
                    : `Dernier signal : ${formatDate(data.bot.data.lastHeartbeatAt)}`}
                </p>
                <p>
                  Synchronisation Discord :{' '}
                  <strong
                    className={
                      data.bot.data.syncState === 'error' ? 'text-signal' : data.bot.data.syncState === 'ok' ? 'text-ok' : 'text-gold'
                    }
                  >
                    {data.bot.data.syncState === 'ok' ? 'correcte' : data.bot.data.syncState === 'error' ? 'en erreur' : 'inconnue'}
                  </strong>
                  {data.bot.data.lastSyncOkAt && (
                    <span className="text-dim"> · dernière réussite {formatDate(data.bot.data.lastSyncOkAt)}</span>
                  )}
                </p>
                {data.bot.data.lastSyncError && (
                  <p className="rounded-md border border-crimson/40 bg-crimson/10 p-2 text-xs">{data.bot.data.lastSyncError}</p>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {data.roles && (
        <section className="card p-6 lg:col-span-2" aria-labelledby="d-roles">
          <h2 id="d-roles" className="eyebrow">
            Qui a quel rôle
          </h2>
          <div className="mt-4">
            {data.roles.status === 'unavailable' && <Unavailable what="Répartition des rôles" />}
            {data.roles.status === 'empty' && <Empty>Aucun rôle n&apos;est attribué aux membres synchronisés.</Empty>}
            {data.roles.status === 'ok' && (
              <ul className="space-y-2">
                {(() => {
                  const max = Math.max(...data.roles.data.map((r) => r.members), 1);
                  return data.roles.data.slice(0, 12).map((r) => (
                    <li key={r.roleId} className="grid grid-cols-[minmax(0,12rem)_1fr_3rem] items-center gap-3 text-sm">
                      <RoleChip name={r.name} color={r.color} />
                      <div className="h-2 overflow-hidden rounded-full bg-panel-2" aria-hidden="true">
                        <div className="h-full rounded-full bg-crimson" style={{ width: `${Math.max(2, (r.members / max) * 100)}%` }} />
                      </div>
                      <span className="text-right font-mono">{r.members}</span>
                    </li>
                  ));
                })()}
              </ul>
            )}
          </div>
        </section>
      )}

      {data.announcements && (
        <section className="card p-6" aria-labelledby="d-annonces">
          <div className="flex items-center justify-between">
            <h2 id="d-annonces" className="eyebrow">
              Annonces
            </h2>
            <Link href="/annonces" className="inline-flex min-h-11 items-center text-xs text-dim underline hover:text-fg">
              Tout voir
            </Link>
          </div>
          <div className="mt-4">
            {data.announcements.status === 'unavailable' && <Unavailable what="Annonces" />}
            {data.announcements.status === 'empty' && <Empty>Aucune annonce en cours.</Empty>}
            {data.announcements.status === 'ok' && (
              <ul className="space-y-3">
                {data.announcements.data.map((a) => (
                  <li key={a.id} className="text-sm">
                    <p className="flex items-center gap-2 font-semibold">
                      {a.pinned && <Icon name="pin" className="size-3.5 text-gold" />}
                      {a.title}
                    </p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-dim">
                      <span className={`rounded-full border px-2 py-0.5 ${IMPORTANCE_STYLE[a.importance]}`}>
                        {IMPORTANCE[a.importance]}
                      </span>
                      {formatDate(a.publishAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {data.events && (
        <section className="card p-6 lg:col-span-3" aria-labelledby="d-events">
          <div className="flex items-center justify-between">
            <h2 id="d-events" className="eyebrow">
              Activité récente
            </h2>
            <Link href="/admin/audit" className="inline-flex min-h-11 items-center text-xs text-dim underline hover:text-fg">
              Journal d&apos;audit
            </Link>
          </div>
          <div className="mt-4">
            {data.events.status === 'unavailable' && <Unavailable what="Événements" />}
            {data.events.status === 'empty' && <Empty>Aucune activité enregistrée pour le moment.</Empty>}
            {data.events.status === 'ok' && (
              <ul className="divide-y divide-line text-sm">
                {data.events.data.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span title={e.action}>{auditLabel(e.action)}</span>
                      {e.actorName && <span className="text-dim"> · {e.actorName}</span>}
                    </span>
                    <time className="text-xs text-dim" dateTime={e.createdAt}>
                      {formatDate(e.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {nothing && (
        <section className="card p-6 lg:col-span-3">
          <Empty>
            Aucune statistique n&apos;est affichée : vos rôles actuels ne donnent accès à aucune donnée de synthèse. Les modules accessibles
            sont dans le menu.
          </Empty>
        </section>
      )}
      <p className="text-xs text-dim lg:col-span-3">Données lues le {formatDate(data.generatedAt)}.</p>
    </div>
  );
}
