import Link from 'next/link';
import type { Overview } from '@robrun/core';

const nf = new Intl.NumberFormat('fr-FR');
const df = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' });
const REGIONS: Record<string, string> = { eu: 'Europe', na: 'Amérique du Nord' };

/** Résumé du jeu pour le tableau de bord : lecture du cache SEULE (aucun appel à un fournisseur) ; l'état « périmé » est dit clairement. */
export function IntelSummary({ o, now }: { o: Overview; now: Date }) {
  const clan = o.clan;
  const stale = o.players.source.status !== 'fresh';
  const left = clan?.wipe ? new Date(clan.wipe.likely).getTime() - now.getTime() : null;
  return (
    <section aria-labelledby="dh-jeu" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dh-jeu" className="text-lg font-display font-medium">
          Le jeu en ce moment
        </h2>
        <Link href="/renseignements" className="inline-flex min-h-11 items-center text-sm text-signal underline underline-offset-2">
          Tous les renseignements
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-sm text-dim">Joueurs sur Steam</p>
          <p className="mt-1 text-2xl font-medium tabular-nums">{o.players.now === null ? '—' : nf.format(o.players.now)}</p>
          <p className="mt-1 text-xs text-muted">
            {o.players.change24h === null
              ? 'Tendance en cours de relevé'
              : `${o.players.change24h > 0 ? '+' : ''}${o.players.change24h.toLocaleString('fr-FR')} % sur 24 h`}
          </p>
        </div>
        <div className="card p-4 sm:col-span-2">
          <p className="text-sm text-dim">Serveur du clan</p>
          {clan && !clan.sessionChanged ? (
            <>
              <p className="mt-1 text-lg font-medium">
                {clan.serverName} <span className="text-sm font-normal text-dim">· {REGIONS[clan.region] ?? clan.region}</span>
              </p>
              {clan.closed ? (
                <p role="alert" className="mt-1 text-sm text-signal">
                  Serveur constaté fermé : aucune remise à zéro n’a été lancée, un Wipe se décide à la main.
                </p>
              ) : clan.wipe && left !== null ? (
                <p className="mt-1 text-sm text-dim">
                  <span className="mr-2 rounded border border-gold/50 px-1.5 py-0.5 text-xs text-gold">Estimation</span>
                  Fin probable vers le {df.format(new Date(clan.wipe.likely))}
                </p>
              ) : (
                <p className="mt-1 text-sm text-dim">Wipe : pas assez de données pour estimer.</p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-dim">
              {clan?.sessionChanged ? 'Nouvelle session : le serveur du clan est à choisir.' : 'Aucun serveur choisi.'}
            </p>
          )}
        </div>
      </div>
      <p className="hint">
        Sources : Steam et MetaForge{o.players.source.fetchedAt ? ` · joueurs actualisés le ${df.format(o.players.source.fetchedAt)}` : ''}
        {stale && <span className="ml-1 text-gold">· données périmées ou indisponibles</span>}
      </p>
    </section>
  );
}
