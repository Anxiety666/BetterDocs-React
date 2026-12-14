'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { Icon } from './icons';
import { ErrorBox, Loading } from './ui/states';

interface Status {
  state: 'connected' | 'disconnected' | 'unknown';
  reason: 'ok' | 'never_seen' | 'signal_expired' | 'gateway_down';
  lastHeartbeatAt: string | null;
  heartbeatAgeSeconds: number | null;
  uptimeSeconds: number | null;
  version: string | null;
  syncState: 'ok' | 'error' | 'unknown';
  lastSyncAt: string | null;
  lastSyncOkAt: string | null;
  lastSyncError: string | null;
}

const STATE = {
  connected: { label: 'Connecté', style: 'text-ok border-ok/40', text: 'Le bot est en ligne et connecté à Discord.' },
  disconnected: {
    label: 'Déconnecté',
    style: 'text-signal border-crimson/50',
    text: 'Le bot est actif mais sa connexion à Discord est coupée, ou il a été arrêté.',
  },
  unknown: { label: 'Inconnu', style: 'text-gold border-gold/50', text: '' },
} as const;

function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} j ${h % 24} h`;
}

export function BotStatusView({ csrfToken }: { csrfToken: string }) {
  const [s, setS] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ status: Status }>('/api/bot/status', csrfToken);
    if (r.ok) {
      setError(null);
      setS(r.data.status);
      setLoadedAt(new Date());
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const t = setInterval(() => void load(), 15_000);
    return () => clearInterval(t);
  }, [load]);

  if (error && !s) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!s) return <Loading label="Lecture de l’état du bot…" />;
  const st = STATE[s.state];
  const unknownText =
    s.reason === 'never_seen'
      ? 'Le bot ne s’est jamais manifesté : il n’a pas encore été démarré, ou n’atteint pas la base de données.'
      : `Aucun signal depuis ${s.heartbeatAgeSeconds !== null ? duration(s.heartbeatAgeSeconds) : 'longtemps'} : l’état est inconnu et n’est pas considéré comme connecté.`;

  return (
    <div className="space-y-6">
      {error && (
        <ErrorBox
          message={`Actualisation impossible : ${error} (les valeurs ci-dessous peuvent être périmées).`}
          onRetry={() => void load()}
        />
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6" aria-labelledby="b-etat">
          <h2 id="b-etat" className="eyebrow">
            Bot Discord
          </h2>
          <p className={`mt-4 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-lg font-display font-medium ${st.style}`}>
            <Icon name="bot" className="size-5" /> {st.label}
          </p>
          <p className="mt-3 text-sm text-dim">{s.state === 'unknown' ? unknownText : st.text}</p>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-dim">Dernier signal de vie</dt>
              <dd>
                {s.lastHeartbeatAt
                  ? `${formatDate(s.lastHeartbeatAt)}${s.heartbeatAgeSeconds !== null ? ` (il y a ${duration(s.heartbeatAgeSeconds)})` : ''}`
                  : 'Jamais'}
              </dd>
            </div>
            <div>
              <dt className="text-dim">Temps de fonctionnement</dt>
              <dd>{s.uptimeSeconds !== null ? duration(s.uptimeSeconds) : '—'}</dd>
            </div>
            <div>
              <dt className="text-dim">Version</dt>
              <dd className="font-mono">{s.version ?? '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="card p-6" aria-labelledby="b-sync">
          <h2 id="b-sync" className="eyebrow">
            Synchronisation Discord
          </h2>
          <p
            className={`mt-4 text-lg font-semibold ${s.syncState === 'ok' ? 'text-ok' : s.syncState === 'error' ? 'text-signal' : 'text-gold'}`}
          >
            {s.syncState === 'ok'
              ? 'Dernière synchronisation réussie'
              : s.syncState === 'error'
                ? 'Dernière synchronisation en erreur'
                : 'Aucune synchronisation enregistrée'}
          </p>
          <dl className="mt-5 space-y-4 text-sm">
            <div>
              <dt className="text-dim">Dernière tentative</dt>
              <dd>{formatDate(s.lastSyncAt)}</dd>
            </div>
            <div>
              <dt className="text-dim">Dernière réussite</dt>
              <dd>{formatDate(s.lastSyncOkAt)}</dd>
            </div>
            {s.lastSyncError && (
              <div>
                <dt className="text-dim">Dernière erreur (nettoyée de tout secret)</dt>
                <dd className="mt-1 rounded-md border border-crimson/40 bg-crimson/10 p-3 font-mono text-xs">{s.lastSyncError}</dd>
              </div>
            )}
          </dl>
        </section>
      </div>
      <section className="card p-5 text-sm" aria-labelledby="b-aide">
        <h2 id="b-aide" className="text-base font-display font-medium">
          Que faire selon l’état ?
        </h2>
        <ul className="mt-3 space-y-2 text-dim">
          <li>
            <strong className="text-fg">Connecté, synchronisation réussie</strong> : tout va bien, il n’y a rien à faire.
          </li>
          <li>
            <strong className="text-fg">Déconnecté ou inconnu</strong> : le bot est arrêté ou ne joint pas Discord. Les messages (annonces,
            opérations, rappels, automatisations) ne partent plus, mais rien n’est perdu : ils reprennent au redémarrage. Redémarrez le
            service du bot sur votre hébergement.
          </li>
          <li>
            <strong className="text-fg">Synchronisation en erreur</strong> : les listes de membres et de rôles peuvent être en retard. Les
            droits, eux, sont toujours revérifiés auprès de Discord ; en cas d’échec, l’accès est refusé par sécurité.
          </li>
        </ul>
        <p className="mt-3 text-xs text-dim">
          Ce qui se règle ailleurs : salons et rôles dans « Automatisation », « Configuration » et « Opérations » ; le jeton du bot et
          l’accès à la base se configurent uniquement sur le serveur, jamais depuis le site.
        </p>
      </section>
      <p className="flex flex-wrap items-center justify-between gap-3 text-xs text-dim">
        <span>
          Actualisé automatiquement toutes les 15 s{loadedAt ? ` · dernière lecture ${formatDate(loadedAt)}` : ''}. Un signal de vie périmé
          n&apos;est jamais interprété comme « connecté ».
        </span>
        <button type="button" className="btn !py-1.5" onClick={() => void load()}>
          <Icon name="refresh" className="size-4" /> Actualiser
        </button>
      </p>
    </div>
  );
}
