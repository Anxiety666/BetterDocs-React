'use client';

import { GameItemVisual } from './assets/game-images';
import { glyphKindOf } from '@/lib/glyph-kind';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { LineChart, SourceNote, countdown, fmt, regionName, when, type News, type Overview } from './intel-center';
import { ErrorBox, Loading } from './ui/states';

/**
 * ZOBIUM LIVE : lecture éditoriale du jeu en direct (consultation seulement). Mêmes données PUBLIQUES et mêmes routes que
 * « Renseignements » (MetaForge, Steam) : rien n'est inventé, chaque bloc cite sa source et sa date d'actualisation.
 * L'administration de la veille reste sur /admin/veille.
 */
interface Published {
  slug: string;
  title: string;
  kindLabel: string;
  change: 'NEW' | 'UPDATED';
  fields: string[];
  at: string;
}
type Filter = 'all' | 'updates' | 'news';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'updates', label: 'Mises à jour du jeu' },
  { id: 'news', label: 'Actualités' },
];

function Badge({ n, fresh }: { n: News; fresh?: boolean }) {
  return (
    <>
      <span className={`chip ${n.isUpdate ? 'chip-u' : ''}`}>{n.isUpdate ? 'Mise à jour' : 'Actualité'}</span>
      {fresh && <span className="chip live-new u-text">Nouveau</span>}
    </>
  );
}

/** Dernière publication déjà vue sur CE navigateur (jamais envoyée au serveur) : sert à signaler ce qui est nouveau. */
const SEEN_KEY = 'robrun.live.seen.v1';
const REFRESH_MS = 90_000;
const ago = (ms: number) => (ms < 60_000 ? 'à l’instant' : `il y a ${Math.floor(ms / 60_000)} min`);

function Featured({ n, fresh }: { n: News; fresh: boolean }) {
  return (
    <article className="da-board da-brackets relative overflow-hidden p-6 sm:p-10" aria-labelledby="live-une">
      <p className="da-label mb-3">À LA UNE</p>
      <div className="flex flex-wrap items-center gap-2">
        <Badge n={n} fresh={fresh} />
        <span className="text-xs text-muted">
          {when(n.at)}
          {n.author ? ` · ${n.author}` : ''}
        </span>
      </div>
      <h2 id="live-une" className="display mt-3 text-balance text-3xl sm:text-5xl">
        {n.title}
      </h2>
      {n.summary && <p className="mt-3 max-w-2xl text-pretty text-dim sm:text-lg">{n.summary}</p>}
      {n.url && (
        <a
          href={n.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium u-text underline-offset-4 hover:underline"
        >
          Lire la publication originale <span aria-hidden="true">↗</span>
        </a>
      )}
    </article>
  );
}

function Openings({ data }: { data: Overview }) {
  const regions = data.servers.regions;
  const planned = regions.filter((r) => r.nextOpeningAt);
  return (
    <section className="da-raised p-5 sm:p-6" aria-labelledby="live-ouv">
      <p className="da-label mb-1">SERVEURS</p>
      <h2 id="live-ouv" className="sec-title">
        Ouvertures de serveurs
      </h2>
      {data.servers.source.status === 'unavailable' && regions.length === 0 ? (
        <p className="mt-3 text-sm text-dim">Les données de serveurs sont indisponibles pour le moment.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {regions.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium">{regionName(r.id)}</p>
                <p className="text-sm text-dim tabular-nums">{fmt(r.count)} serveur(s) ouvert(s)</p>
              </div>
              <div className="shrink-0 text-right">
                {r.nextOpeningAt ? (
                  <>
                    <p className="font-display text-lg tabular-nums u-text">{countdown(new Date(r.nextOpeningAt).toISOString())}</p>
                    <p className="text-xs text-muted">le {when(r.nextOpeningAt)}</p>
                  </>
                ) : (
                  <p className="text-sm text-muted">Aucune ouverture planifiée</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {planned.length === 0 && regions.length > 0 && (
        <p className="hint mt-3">Aucune ouverture annoncée par MetaForge : aucune heure n’est estimée ici.</p>
      )}
      <SourceNote s={data.servers.source} label="Serveurs" />
    </section>
  );
}

export function LiveCenter({ csrfToken, canWiki }: { csrfToken: string; canWiki: boolean }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<Published[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [loadedAt, setLoadedAt] = useState<number>(0);
  const [now, setNow] = useState(0);
  const [seenAt] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const v = Number(localStorage.getItem(SEEN_KEY));
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  });
  const [refreshing, setRefreshing] = useState(false);

  const [reloads, setReloads] = useState(0);
  const manualRef = useRef(false);
  const hasData = useRef(false);
  const load = (manual: boolean) => {
    manualRef.current = manual;
    if (manual) setRefreshing(true);
    setReloads((x) => x + 1);
  };

  useEffect(() => {
    let alive = true;
    void api<Overview>('/api/intel', csrfToken).then((r) => {
      if (!alive) return;
      if (r.ok) {
        hasData.current = true;
        setData(r.data);
        setError(null);
        setLoadedAt(Date.now());
        setNow(Date.now());
      } else if (manualRef.current || !hasData.current) setError(r.message);
      manualRef.current = false;
      setRefreshing(false);
    });
    return () => {
      alive = false;
    };
  }, [csrfToken, reloads]);

  // Rafraîchissement discret : seulement onglet visible, jamais en rafale (le serveur reste protégé par ses quotas et son cache).
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === 'visible') setReloads((x) => x + 1);
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  // Mémorise la publication la plus récente vue, mais seulement après l'affichage (les « Nouveau » restent visibles pendant la visite).
  useEffect(() => {
    const newest = Math.max(0, ...(data?.news.items ?? []).map((n) => new Date(n.at).getTime() || 0));
    if (!newest) return undefined;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(SEEN_KEY, String(newest));
      } catch {
        /* stockage indisponible */
      }
    }, 5000);
    return () => clearTimeout(t);
  }, [data]);

  useEffect(() => {
    if (canWiki) void api<{ items: Published[] }>('/api/live/updates', csrfToken).then((r) => setPublished(r.ok ? r.data.items : []));
  }, [csrfToken, canWiki]);

  const series = useMemo(() => (data?.history ?? []).map((p) => ({ at: new Date(p.at).getTime(), v: p.players })), [data]);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Loading label="Chargement du direct…" />;

  const items = data.news.items;
  const [featured, ...rest] = items;
  const second = filter === 'all' ? rest.slice(0, 2) : [];
  const shown = (filter === 'all' ? rest.slice(2) : rest).filter((n) =>
    filter === 'all' ? true : filter === 'updates' ? n.isUpdate : !n.isUpdate,
  );
  const isFresh = (n: News) => seenAt !== null && seenAt > 0 && new Date(n.at).getTime() > seenAt;
  const freshCount = items.filter(isFresh).length;
  const open = data.servers.regions.reduce((n, r) => n + r.count, 0);
  const c = data.players.change24h;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3 text-sm" role="status" aria-live="polite">
        <p className="inline-flex items-center gap-2 text-dim">
          <span className="live-dot" aria-hidden="true" />
          <span>
            Direct · actualisé {ago(now - loadedAt)}
            {freshCount > 0 && (
              <>
                {' · '}
                <strong className="u-text">
                  {freshCount} nouveauté{freshCount > 1 ? 's' : ''} depuis votre dernière visite
                </strong>
              </>
            )}
          </span>
        </p>
        <button type="button" className="btn !min-h-11 shrink-0 !px-3" onClick={() => load(true)} disabled={refreshing}>
          {refreshing ? 'Actualisation…' : 'Actualiser'}
        </button>
      </div>
      <p className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm" aria-label="Pouls du jeu">
        <span className="inline-flex items-center gap-2">
          <strong className="font-display text-lg tabular-nums">{fmt(data.players.now)}</strong>
          <span className="text-dim">joueurs sur Steam</span>
        </span>
        {c !== null && (
          <span className="text-dim tabular-nums">
            {c > 0 ? '+' : ''}
            {c.toLocaleString('fr-FR')} % sur 24 h
          </span>
        )}
        <span className="text-dim tabular-nums">
          {data.servers.source.status === 'unavailable' ? 'Serveurs : indisponible' : `${fmt(open)} serveurs ouverts`}
        </span>
      </p>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 lg:col-span-7">
          {featured ? (
            <Featured n={featured} fresh={isFresh(featured)} />
          ) : (
            <p className="card p-5 text-sm text-dim">Aucune actualité disponible pour le moment.</p>
          )}
          <SourceNote s={data.news.source} label="Actualités" />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <Openings data={data} />
        </div>
      </div>

      {second.length > 0 && (
        <section aria-label="À lire aussi" className="space-y-3">
          <p className="da-label">À LIRE AUSSI</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {second.map((n) => (
              <li key={n.id} className="da-raised flex flex-col gap-2 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge n={n} fresh={isFresh(n)} />
                  <span className="text-xs text-muted">{when(n.at)}</span>
                </div>
                <p className="display text-xl">{n.title}</p>
                {n.summary && <p className="line-clamp-3 text-sm text-dim">{n.summary}</p>}
                {n.url && (
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-auto inline-flex min-h-11 items-center text-sm u-text underline underline-offset-2"
                  >
                    Publication originale ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {rest.length > 2 && (
        <section aria-labelledby="live-flux" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="live-flux" className="sec-title">
              Fil des publications
            </h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les publications">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  className={`btn !min-h-11 ${filter === f.id ? 'btn-primary' : ''}`}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-sm text-dim">Aucune publication dans cette catégorie.</p>
          ) : (
            <ol className="relative space-y-3 border-l border-white/10 pl-5">
              {shown.map((n) => (
                <li key={n.id} className="relative">
                  <span className="absolute -left-[1.6rem] top-2 size-2 rounded-full bg-[var(--u)]" aria-hidden="true" />
                  <div className="da-raised p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge n={n} fresh={isFresh(n)} />
                      <span className="text-xs text-muted">{when(n.at)}</span>
                    </div>
                    <p className="mt-2 font-medium">{n.title}</p>
                    {n.summary && <p className="mt-1 line-clamp-3 text-sm text-dim">{n.summary}</p>}
                    {n.url && (
                      <a
                        href={n.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex min-h-11 items-center text-sm u-text underline underline-offset-2"
                      >
                        Publication originale ↗
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="da-raised p-5 sm:p-6 lg:col-span-7" aria-labelledby="live-joueurs">
          <p className="da-label mb-1">JOUEURS</p>
          <h2 id="live-joueurs" className="sec-title">
            Joueurs connectés, 7 jours
          </h2>
          <div className="mt-4">
            <LineChart points={series} label="Courbe du nombre de joueurs connectés sur Steam sur 7 jours" />
          </div>
          <p className="hint mt-2">Historique relevé par ce site (Steam n’en publie pas) : il se construit au fil du temps.</p>
          <SourceNote s={data.players.source} label="Joueurs" />
        </section>
        {canWiki && (
          <section className="da-raised p-5 sm:p-6 lg:col-span-5" aria-labelledby="live-fiches">
            <p className="da-label mb-1">ENCYCLOPÉDIE</p>
            <h2 id="live-fiches" className="sec-title">
              Dans l’encyclopédie
            </h2>
            {published === null ? (
              <p className="mt-3 text-sm text-dim">Chargement…</p>
            ) : published.length === 0 ? (
              <p className="mt-3 text-sm text-dim">
                Aucune fiche publiée récemment suite à une mise à jour du jeu. Les changements détectés sont relus par l’équipe avant toute
                publication.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-white/5">
                {published.slice(0, 6).map((p) => (
                  <li key={p.slug}>
                    <Link href={`/encyclopedie/${p.slug}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:text-fg">
                      <GameItemVisual slug={p.slug} kind={glyphKindOf(p.kindLabel)} className="h-9 w-14 shrink-0 text-dim" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.title}</span>
                        <span className="text-xs text-muted">
                          {p.kindLabel} · {p.change === 'NEW' ? 'nouvelle fiche' : 'fiche mise à jour'} · {when(p.at)}
                        </span>
                      </span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <p className="text-sm text-dim">
        Pour explorer les serveurs un par un, le serveur du clan et le Wipe estimé :{' '}
        <Link href="/renseignements" className="u-text underline underline-offset-4">
          Renseignements
        </Link>
        .
      </p>
    </div>
  );
}
