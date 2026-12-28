'use client';

import Link from 'next/link';
import { formatDate } from '@/lib/format';

/** Raison exacte d'un échec de lecture Discord (13.7.6) : famille, statut HTTP, code Discord, appel, explication, que faire. */
export interface DiscordFailureView {
  kind: 'network' | 'permissions' | 'configuration' | 'temporary' | 'invalid_response' | 'unknown';
  label: string;
  status: number | null;
  discordCode: number | null;
  route: string | null;
  detail: string;
  what: string;
  why: string;
  how: string;
  retryable: boolean;
}

export interface DiscordLinkState {
  ok: boolean;
  syncedAt: string | null;
  skipped?: number;
  channelCount?: number;
  failure?: DiscordFailureView;
}

const MARK: Record<DiscordFailureView['kind'], string> = {
  network: '◌ Réseau',
  permissions: '⛔ Permissions',
  configuration: '⚙ Configuration',
  temporary: '⏳ Temporaire',
  invalid_response: '⚠ Réponse inattendue',
  unknown: '? Inconnu',
};

/**
 * État de la lecture des salons Discord : en panne, la cause exacte (jamais « injoignable » seul), « Réessayer », la dernière synchronisation
 * et le lien vers le centre de diagnostic. Le diagnostic n'est ouvert qu'aux administrateurs : le lien mène à la page, qui contrôle l'accès.
 */
export function DiscordLinkStatus({
  state,
  onRetry,
  busy,
  lastOk,
}: {
  state: DiscordLinkState;
  onRetry: () => void;
  busy?: boolean;
  /** Dernière lecture réussie connue côté navigateur (la panne actuelle n'a pas de date de succès). */
  lastOk?: string | null;
}) {
  if (state.ok) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs text-dim" data-testid="discord-link-ok">
        <span>
          Salons lus sur Discord le {formatDate(state.syncedAt)} ({state.channelCount ?? 0} utilisables
          {state.skipped ? `, ${state.skipped} élément(s) illisible(s) écarté(s) par prudence` : ''}).
        </span>
        <button type="button" className="btn-quiet !py-1 !text-xs" onClick={onRetry} disabled={busy}>
          {busy ? 'Lecture…' : 'Actualiser'}
        </button>
      </p>
    );
  }
  const f = state.failure;
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-gold/50 p-3 text-sm" data-testid="discord-link-error">
      <p className="font-medium">
        <span aria-hidden="true">{f ? MARK[f.kind] : MARK.unknown}</span> {f?.label ?? 'Lecture des salons impossible'}
      </p>
      {f && (
        <>
          <p>{f.what}</p>
          <p className="text-dim">Pourquoi : {f.why}</p>
          <p>À faire : {f.how}</p>
          <p className="text-xs text-dim">
            Détail technique : {f.route ?? 'appel inconnu'}
            {f.status ? ` · HTTP ${f.status}` : ''}
            {f.discordCode ? ` · code Discord ${f.discordCode}` : ''} · « {f.detail} »
          </p>
        </>
      )}
      <p className="text-xs text-dim">
        Dernière synchronisation réussie : {lastOk ? formatDate(lastOk) : 'aucune depuis l’ouverture de cette page'}.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={onRetry} disabled={busy}>
          {busy ? 'Nouvelle tentative…' : 'Réessayer'}
        </button>
        <Link href="/admin/discord/diagnostic" className="btn-quiet">
          Ouvrir le centre de diagnostic
        </Link>
      </div>
    </div>
  );
}
