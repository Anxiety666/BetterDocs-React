'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { ErrorBox, Loading } from './ui/states';

/** Page « Renseignements » : données PUBLIQUES du jeu (MetaForge, Steam). Chaque bloc indique sa source, sa date d'actualisation et son état. */
export interface Source {
  provider: 'metaforge' | 'steam';
  status: 'fresh' | 'stale' | 'unavailable';
  fetchedAt: string | null;
  error: { code: string; label: string } | null;
  link: string;
}
export interface News {
  id: string;
  title: string;
  url: string | null;
  author: string;
  at: number;
  summary: string;
  isUpdate: boolean;
}
interface Clan {
  region: string;
  serverId: number;
  serverName: string;
  type: string | null;
  startedAt: string | null;
  sessionName: string | null;
  sessionChanged: boolean;
  closed: boolean;
  closedDetectedAt: string | null;
  wipe: { basedOn: number; medianDays: number; earliest: string; likely: string; latest: string } | null;
}
export interface Overview {
  canManage: boolean;
  players: { now: number | null; change24h: number | null; peak24h: number | null; source: Source };
  servers: {
    regions: { id: string; name: string; count: number; nextOpeningAt: number | null }[];
    types: { id: string; name: string; count: number }[];
    source: Source;
  };
  news: { items: News[]; source: Source };
  clan: Clan | null;
  history: { at: string; players: number }[];
}
interface ServerRow {
  region: string;
  serverId: number;
  name: string;
  type: string;
  startedAt: string | null;
  closedAt: string | null;
  peak: number;
  occupancy: number;
  wipes: number;
  scheduled: boolean;
}
interface ServersPage {
  total: number;
  page: number;
  pages: number;
  items: ServerRow[];
  source: Source;
}
interface Item {
  slug: string;
  name: string;
  category: string;
  type: string;
  tier: number | null;
  text: string;
  size: string | null;
  sell: number | null;
  buy: number | null;
  stats: [string, string][];
}
interface Weapon {
  slug: string;
  name: string;
  type: string;
  tier: number | null;
  magazine: number;
  automatic: boolean;
  damage: number;
  fullRange: number;
  head: number;
  cooldownMs: number;
  reloadMs: number;
  pellets: number;
}
interface Heist {
  slug: string;
  name: string;
  type: string;
  description: string;
  security: { cameras: number; alarms: number };
  guaranteed: { cash: [number, number]; value: [number, number] };
  possible: { name: string }[];
  bestFind: { name: string } | null;
  potential: number | null;
  openSeconds: number | null;
  gear: { name: string; role: string }[];
}

const REGIONS: Record<string, string> = { eu: 'Europe', na: 'Amérique du Nord' };
const TYPES: Record<string, string> = { 'first-timers': 'Nouveaux joueurs', veterans: 'Vétérans' };
export const regionName = (id: string) => REGIONS[id] ?? id.toUpperCase();
const typeName = (id: string | null) => (id ? (TYPES[id] ?? id) : '—');
const nf = new Intl.NumberFormat('fr-FR');
export const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : nf.format(n));
const df = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' });
export const when = (v: string | number | null) => (v ? df.format(new Date(v)) : '—');
const DAY = 86_400_000;
export function age(from: string | null, now = Date.now()): string {
  if (!from) return '—';
  const ms = now - new Date(from).getTime();
  if (ms < 3_600_000) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (ms < 2 * DAY) return `${Math.round(ms / 3_600_000)} h`;
  return `${Math.round(ms / DAY)} j`;
}
export function countdown(to: string, now = Date.now()): string {
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return 'échéance estimée dépassée';
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d > 0 ? `dans ${d} j ${h} h` : h > 0 ? `dans ${h} h ${m} min` : `dans ${m} min`;
}
const occupancyLabel = (n: number) => (n <= 0 ? 'Calme' : `Niveau ${n}`);

/** Source, date d'actualisation et état : affichés sous chaque bloc de données externes. */
export function SourceNote({ s, label }: { s: Source; label?: string }) {
  const name = s.provider === 'metaforge' ? 'MetaForge' : 'Steam';
  const state =
    s.status === 'fresh'
      ? null
      : s.status === 'stale'
        ? 'Donnée périmée : le fournisseur ne répond plus.'
        : 'Données indisponibles pour le moment.';
  return (
    <p className="hint mt-3" data-source={s.provider} data-status={s.status}>
      {label ? `${label} · ` : ''}Source :{' '}
      <a href={s.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
        {name}
      </a>
      {s.fetchedAt ? ` · actualisé le ${when(s.fetchedAt)}` : ''}
      {state && <span className="ml-1 text-gold">· {state}</span>}
      {s.status === 'fresh' && s.error && <span className="ml-1 text-dim">· {s.error.label}</span>}
    </p>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-dim">{label}</p>
      <p className="mt-1 text-2xl font-medium tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

/** Courbe simple (une seule série, accent unique) : repères en abscisse et en ordonnée, jamais de point inventé. */
export function LineChart({ points, label }: { points: { at: number; v: number }[]; label: string }) {
  if (points.length < 2)
    return (
      <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">
        L’historique apparaîtra quand assez de relevés auront été enregistrés (un relevé toutes les 10 minutes).
      </p>
    );
  const W = 640;
  const H = 200;
  const pad = { l: 52, r: 12, t: 12, b: 24 };
  const xs = points.map((p) => p.at);
  const vs = points.map((p) => p.v);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const span = hi - lo || 1;
  const X = (t: number) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - lo) / span) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.at).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(' ');
  const ticks = [lo, lo + span / 2, hi];
  const dayFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full text-dim">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" opacity="0.4" />
          <text x={pad.l - 6} y={Y(t) + 4} textAnchor="end" fontSize="11" fill="currentColor" className="tabular-nums">
            {nf.format(Math.round(t))}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="var(--color-signal)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <text x={pad.l} y={H - 6} fontSize="11" fill="currentColor">
        {dayFmt.format(x0)}
      </text>
      <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="11" fill="currentColor">
        {dayFmt.format(x1)}
      </text>
    </svg>
  );
}

// ------------------------------------------------------------------------------------------------------------ onglets
function ClanCard({ clan, canManage, onChoose }: { clan: Clan | null; canManage: boolean; onChoose: () => void }) {
  if (!clan)
    return (
      <section className="card space-y-2 p-5" aria-labelledby="clan-titre">
        <h2 id="clan-titre" className="font-medium">
          Serveur du clan
        </h2>
        <p className="text-sm text-dim">Aucun serveur n’est choisi pour la session de jeu en cours.</p>
        {canManage ? (
          <button type="button" className="btn btn-primary" onClick={onChoose}>
            Choisir le serveur du clan
          </button>
        ) : (
          <p className="hint">Un administrateur peut le choisir dans la liste des serveurs.</p>
        )}
      </section>
    );
  return (
    <section className="card space-y-3 p-5" aria-labelledby="clan-titre">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="clan-titre" className="font-medium">
          Serveur du clan
        </h2>
        {canManage && (
          <button type="button" className="btn !py-1" onClick={onChoose}>
            Changer de serveur
          </button>
        )}
      </div>
      <p className="text-xl font-medium">{clan.serverName}</p>
      <p className="text-sm text-dim">
        {regionName(clan.region)} · {typeName(clan.type)}
        {clan.startedAt ? ` · ouvert depuis ${age(clan.startedAt)}` : ''}
      </p>
      {clan.sessionChanged ? (
        <p role="status" className="rounded-md border border-gold/40 bg-gold/10 p-3 text-sm">
          Une nouvelle session de jeu est active : ce serveur était lié à « {clan.sessionName ?? 'une ancienne session'} ». Choisissez le
          nouveau serveur du clan.
        </p>
      ) : clan.closed ? (
        <p role="alert" className="rounded-md border border-crimson/40 bg-crimson/10 p-3 text-sm">
          Ce serveur est <strong>fermé</strong>
          {clan.closedDetectedAt ? ` (constaté le ${when(clan.closedDetectedAt)})` : ''}. Rien n’a été remis à zéro : si un Wipe a eu lieu,
          il se lance à la main par les administrateurs principaux (page Sessions), puis on choisit le nouveau serveur.
        </p>
      ) : clan.wipe ? (
        <div className="rounded-md border border-line bg-panel-2 p-3 text-sm" data-testid="wipe-estimate">
          <p>
            <span className="mr-2 rounded border border-gold/50 px-1.5 py-0.5 text-xs text-gold">Estimation</span>
            Fin probable vers le <strong>{when(clan.wipe.likely)}</strong> ({countdown(clan.wipe.likely)})
          </p>
          <p className="mt-2 text-xs text-dim">
            Fourchette du {when(clan.wipe.earliest)} au {when(clan.wipe.latest)}. Calculée d’après {clan.wipe.basedOn} serveurs déjà fermés
            en {regionName(clan.region)} (durée médiane {clan.wipe.medianDays} j). Ce n’est pas une date annoncée par le jeu.
          </p>
        </div>
      ) : (
        <p className="text-sm text-dim">Pas assez de serveurs fermés observés pour estimer la fin de ce serveur.</p>
      )}
      <p className="hint">Associé à la session « {clan.sessionName ?? '—'} ». Ce choix ne modifie ni les finances ni la session.</p>
    </section>
  );
}

function Overview({ data, onChoose }: { data: Overview; onChoose: () => void }) {
  const open = data.servers.regions.reduce((n, r) => n + r.count, 0);
  const series = useMemo(() => data.history.map((p) => ({ at: new Date(p.at).getTime(), v: p.players })), [data.history]);
  const c = data.players.change24h;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Joueurs sur Steam" value={fmt(data.players.now)} note="connectés en ce moment" />
        <Stat
          label="Sur 24 heures"
          value={c === null ? '—' : `${c > 0 ? '+' : ''}${c.toLocaleString('fr-FR')} %`}
          note="par rapport à il y a 24 h"
        />
        <Stat label="Pic sur 24 heures" value={fmt(data.players.peak24h)} note="relevés toutes les 10 min" />
        <Stat
          label="Serveurs ouverts"
          value={data.servers.source.status === 'unavailable' ? '—' : fmt(open)}
          note={data.servers.regions.map((r) => `${regionName(r.id)} ${fmt(r.count)}`).join(' · ') || undefined}
        />
      </div>
      <SourceNote s={data.players.source} label="Joueurs" />
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3" aria-labelledby="hist-titre">
          <h2 id="hist-titre" className="mb-3 font-medium">
            Joueurs connectés sur Steam, 7 derniers jours
          </h2>
          <LineChart points={series} label="Courbe du nombre de joueurs connectés sur Steam sur 7 jours" />
          <p className="hint mt-2">Historique relevé par ce site (Steam ne publie pas d’historique) : il se construit au fil du temps.</p>
        </section>
        <div className="lg:col-span-2">
          <ClanCard clan={data.clan} canManage={data.canManage} onChoose={onChoose} />
        </div>
      </div>
      {data.servers.regions.some((r) => r.nextOpeningAt) && (
        <p className="text-sm text-dim">
          Prochaine ouverture planifiée selon MetaForge :{' '}
          {data.servers.regions
            .filter((r) => r.nextOpeningAt)
            .map((r) => `${regionName(r.id)} le ${when(r.nextOpeningAt)}`)
            .join(' · ')}
          .
        </p>
      )}
      <SourceNote s={data.servers.source} label="Serveurs" />
      <NewsList items={data.news.items.slice(0, 3)} source={data.news.source} />
    </div>
  );
}

function NewsList({ items, source }: { items: News[]; source: Source }) {
  return (
    <section aria-labelledby="news-titre" className="space-y-3">
      <h2 id="news-titre" className="font-medium">
        Actualités du jeu
      </h2>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">Aucune actualité disponible pour le moment.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((n) => (
            <li key={n.id} className="card p-4">
              <p className="font-medium">
                {n.isUpdate && <span className="mr-2 rounded border border-line-strong px-1.5 py-0.5 text-xs text-dim">Mise à jour</span>}
                {n.title}
              </p>
              <p className="mt-1 text-xs text-muted">
                {when(n.at)}
                {n.author ? ` · ${n.author}` : ''}
              </p>
              {n.summary && <p className="mt-2 text-sm text-dim">{n.summary}</p>}
              {n.url && (
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center text-sm text-signal underline underline-offset-2 lg:min-h-9"
                >
                  Lire la publication originale
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <SourceNote s={source} label="Actualités" />
    </section>
  );
}

function Servers({
  csrf,
  canManage,
  regions,
  types,
  clan,
  onChosen,
}: {
  csrf: string;
  canManage: boolean;
  regions: Overview['servers']['regions'];
  types: Overview['servers']['types'];
  clan: Clan | null;
  onChosen: () => void;
}) {
  const fb = useFeedback();
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [type, setType] = useState('');
  const [state, setState] = useState('open');
  const [occupancy, setOccupancy] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ServersPage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [curve, setCurve] = useState<{ row: ServerRow; points: { at: number; v: number }[] | null; note: string | null } | null>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ page: String(page) });
    if (q.trim()) p.set('q', q.trim());
    if (region) p.set('region', region);
    if (type) p.set('type', type);
    if (state) p.set('state', state);
    if (occupancy) p.set('occupancy', occupancy);
    const r = await api<ServersPage>(`/api/intel/servers?${p}`, csrf);
    if (r.ok) {
      setData(r.data);
      setErr(null);
    } else setErr(r.message);
  }, [csrf, page, q, region, type, state, occupancy]);
  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function choose(row: ServerRow) {
    const ok = await fb.confirm({
      title: 'Choisir ce serveur pour le clan ?',
      message: `« ${row.name} » (${regionName(row.region)}) sera le serveur du clan pour la session de jeu en cours. Aucune donnée financière n’est modifiée et aucun Wipe n’est lancé.`,
      confirmLabel: 'Choisir ce serveur',
    });
    if (!ok) return;
    setBusy(`${row.region}:${row.serverId}`);
    const r = await api('/api/intel/clan-server', csrf, { method: 'POST', json: { region: row.region, serverId: row.serverId } });
    setBusy(null);
    if (r.ok) {
      fb.success('Serveur du clan enregistré.');
      onChosen();
    } else fb.error(r.message);
  }
  async function showCurve(row: ServerRow) {
    setCurve({ row, points: null, note: null });
    const r = await api<{ points: { ts: number; population: number }[]; source: Source }>(
      `/api/intel/servers/history?region=${row.region}&id=${row.serverId}`,
      csrf,
    );
    if (!r.ok) return setCurve({ row, points: [], note: r.message });
    setCurve({
      row,
      points: r.data.points.map((p) => ({ at: p.ts, v: p.population })),
      note: r.data.points.length ? null : 'MetaForge ne publie pas encore de courbe pour ce serveur.',
    });
  }

  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => e.preventDefault()}
        role="search"
        aria-label="Filtrer les serveurs"
      >
        <div className="lg:col-span-2">
          <label htmlFor="srv-q" className="label">
            Rechercher un nom
          </label>
          <input
            id="srv-q"
            className="input"
            type="search"
            value={q}
            maxLength={40}
            placeholder="Nom du serveur"
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label htmlFor="srv-region" className="label">
            Région
          </label>
          <select
            id="srv-region"
            className="input"
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {regionName(r.id)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="srv-type" className="label">
            Type
          </label>
          <select
            id="srv-type"
            className="input"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {typeName(t.id)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="srv-state" className="label">
            État
          </label>
          <select
            id="srv-state"
            className="input"
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setPage(1);
            }}
          >
            <option value="open">Ouverts</option>
            <option value="closed">Fermés</option>
            <option value="">Tous</option>
          </select>
        </div>
        <div>
          <label htmlFor="srv-occ" className="label">
            Affluence
          </label>
          <select
            id="srv-occ"
            className="input"
            value={occupancy}
            onChange={(e) => {
              setOccupancy(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes</option>
            <option value="1">Niveau 1</option>
            <option value="2">Niveau 2</option>
          </select>
        </div>
      </form>
      {err && <ErrorBox message={err} onRetry={() => void load()} />}
      {!data && !err && <Loading label="Chargement des serveurs…" />}
      {data?.items.length === 0 && (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">
          Aucun serveur ne correspond. La liste est relevée par le bot : si elle est vide, elle se remplit dans les minutes qui suivent son
          démarrage.
        </p>
      )}
      {data && data.items.length > 0 && (
        <>
          <p className="text-sm text-dim" aria-live="polite">
            {fmt(data.total)} serveur{data.total > 1 ? 's' : ''}
          </p>
          <ul className="grid gap-3 md:grid-cols-2" aria-label="Serveurs de jeu">
            {data.items.map((s) => {
              const isClan = clan?.region === s.region && clan.serverId === s.serverId;
              const key = `${s.region}:${s.serverId}`;
              return (
                <li key={key} className="card flex flex-col gap-2 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium">{s.name}</p>
                    <span className="font-mono text-xs text-muted">n° {s.serverId}</span>
                  </div>
                  <p className="text-sm text-dim">
                    {regionName(s.region)} · {typeName(s.type)} ·{' '}
                    {s.closedAt ? `fermé le ${when(s.closedAt)}` : s.startedAt ? `ouvert depuis ${age(s.startedAt)}` : 'ouvert'}
                  </p>
                  <p className="text-xs text-muted">
                    Affluence : {occupancyLabel(s.occupancy)}
                    {s.peak > 0 ? ` · pic ${fmt(s.peak)} joueurs` : ''}
                    {s.wipes > 0 ? ` · ${s.wipes} Wipe${s.wipes > 1 ? 's' : ''}` : ''}
                    {s.scheduled ? ' · ouverture planifiée' : ''}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {isClan && <span className="rounded border border-ok/50 px-2 py-0.5 text-xs text-ok">Serveur du clan</span>}
                    {s.peak > 0 && (
                      <button type="button" className="btn !py-1" onClick={() => void showCurve(s)}>
                        Courbe de population
                      </button>
                    )}
                    {canManage && !s.closedAt && !isClan && (
                      <button type="button" className="btn btn-primary !py-1" disabled={busy === key} onClick={() => void choose(s)}>
                        Choisir pour le clan
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between">
            <button type="button" className="btn !py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Précédent
            </button>
            <span className="text-sm text-dim">
              Page {data.page} sur {data.pages}
            </span>
            <button type="button" className="btn !py-1" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
              Suivant
            </button>
          </div>
          <SourceNote s={data.source} label="Liste des serveurs" />
        </>
      )}
      {curve && (
        <section className="card space-y-2 p-4" aria-label={`Population de ${curve.row.name}`}>
          <div className="flex items-center justify-between">
            <h3 className="font-medium">Population de « {curve.row.name} »</h3>
            <button type="button" className="btn !py-1" onClick={() => setCurve(null)}>
              Fermer
            </button>
          </div>
          {curve.points === null ? (
            <Loading />
          ) : curve.points.length >= 2 ? (
            <LineChart points={curve.points} label={`Population de ${curve.row.name}`} />
          ) : (
            <p className="text-sm text-dim">{curve.note ?? 'Pas assez de points.'}</p>
          )}
        </section>
      )}
    </div>
  );
}

function Knowledge({ csrf }: { csrf: string }) {
  const [kind, setKind] = useState<'items' | 'weapons' | 'heists'>('items');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<{ categories: Record<string, string>; total: number; items: Item[]; source: Source } | null>(null);
  const [weapons, setWeapons] = useState<{ weapons: Weapon[]; source: Source } | null>(null);
  const [heists, setHeists] = useState<{ heists: Heist[]; source: Source } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const t = setTimeout(
      () =>
        void (async () => {
          const p = new URLSearchParams({ kind });
          if (q.trim()) p.set('q', q.trim());
          if (kind === 'items' && category) p.set('category', category);
          const r = await api<unknown>(`/api/intel/knowledge?${p}`, csrf);
          if (!r.ok) return setErr(r.message);
          setErr(null);
          if (kind === 'items') setItems(r.data as typeof items);
          else if (kind === 'weapons') setWeapons(r.data as typeof weapons);
          else setHeists(r.data as typeof heists);
        })(),
      q ? 250 : 0,
    );
    return () => clearTimeout(t);
  }, [csrf, kind, q, category]);

  const shownWeapons = (weapons?.weapons ?? []).filter((w) => !q.trim() || w.name.toLowerCase().includes(q.trim().toLowerCase()));
  const compare = (weapons?.weapons ?? []).filter((w) => picked.includes(w.slug));
  const rpm = (w: Weapon) => (w.cooldownMs > 0 ? Math.round(60_000 / w.cooldownMs) : 0);
  const dps = (w: Weapon) => (w.cooldownMs > 0 ? Math.round((w.damage * w.pellets * 1000) / w.cooldownMs) : 0);
  const rows: { label: string; get: (w: Weapon) => number; higher: boolean; unit?: string }[] = [
    { label: 'Dégâts par tir', get: (w) => w.damage * w.pellets, higher: true },
    { label: 'Cadence (coups/min)', get: rpm, higher: true },
    { label: 'Dégâts par seconde (théorique)', get: dps, higher: true },
    { label: 'Chargeur', get: (w) => w.magazine, higher: true },
    { label: 'Portée à dégâts pleins', get: (w) => w.fullRange, higher: true },
    { label: 'Rechargement (s)', get: (w) => Math.round(w.reloadMs / 100) / 10, higher: false },
  ];

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Base de connaissances" className="flex flex-wrap gap-2">
        {(
          [
            ['items', 'Objets'],
            ['weapons', 'Armes et comparateur'],
            ['heists', 'Braquages'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={kind === k}
            className={kind === k ? 'btn btn-primary !py-1' : 'btn !py-1'}
            onClick={() => setKind(k)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label htmlFor="kn-q" className="label">
            Rechercher
          </label>
          <input
            id="kn-q"
            className="input"
            type="search"
            value={q}
            maxLength={40}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom"
          />
        </div>
        {kind === 'items' && (
          <div>
            <label htmlFor="kn-cat" className="label">
              Catégorie
            </label>
            <select id="kn-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Toutes</option>
              {Object.entries(items?.categories ?? {}).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {err && <ErrorBox message={err} />}
      {kind === 'items' &&
        (items ? (
          <>
            <p className="text-sm text-dim">
              {fmt(items.total)} objet{items.total > 1 ? 's' : ''}
              {items.total > items.items.length ? ` (60 premiers affichés : précisez la recherche)` : ''}
            </p>
            {items.items.length === 0 && (
              <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">
                Aucun objet à afficher (catalogue indisponible ou recherche sans résultat).
              </p>
            )}
            <ul className="grid gap-3 md:grid-cols-2">
              {items.items.map((i) => (
                <li key={i.slug} className="card space-y-1 p-4">
                  <p className="font-medium">{i.name}</p>
                  <p className="text-xs text-muted">
                    {items.categories[i.category] ?? i.category}
                    {i.type ? ` · ${i.type}` : ''}
                    {i.tier ? ` · niveau ${i.tier}` : ''}
                    {i.size ? ` · ${i.size}` : ''}
                  </p>
                  {i.text && <p className="text-sm text-dim">{i.text}</p>}
                  <p className="text-sm">
                    Vente {fmt(i.sell)} · Achat {fmt(i.buy)}
                  </p>
                  {i.stats.length > 0 && (
                    <p className="text-xs text-muted">
                      {i.stats
                        .slice(0, 4)
                        .map(([a, b]) => `${a} : ${b}`)
                        .join(' · ')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <SourceNote s={items.source} label="Catalogue des objets" />
          </>
        ) : (
          !err && <Loading />
        ))}
      {kind === 'weapons' &&
        (weapons ? (
          <>
            {compare.length > 0 && (
              <div className="card overflow-x-auto p-4" aria-label="Comparateur d’armes">
                <table className="w-full min-w-[320px] text-sm">
                  <caption className="sr-only">Comparaison des armes choisies : la meilleure valeur est en gras</caption>
                  <thead>
                    <tr className="text-left text-dim">
                      <th className="py-1 pr-3 font-normal">Critère</th>
                      {compare.map((w) => (
                        <th key={w.slug} className="px-2 font-medium text-fg">
                          {w.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const vals = compare.map(r.get);
                      const best = compare.length > 1 ? (r.higher ? Math.max(...vals) : Math.min(...vals)) : null;
                      return (
                        <tr key={r.label} className="border-t border-line">
                          <td className="py-1.5 pr-3 text-dim">{r.label}</td>
                          {vals.map((v, i) => (
                            <td
                              key={compare[i]!.slug}
                              className={`px-2 tabular-nums ${best !== null && v === best ? 'font-semibold text-ok' : ''}`}
                            >
                              {fmt(v)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="hint mt-2">
                  Valeurs publiées par MetaForge. « Dégâts par seconde » est un calcul théorique (dégâts × cadence), sans tenir compte du
                  rechargement.
                </p>
              </div>
            )}
            <p className="text-sm text-dim">Cochez jusqu’à 3 armes pour les comparer.</p>
            <ul className="grid gap-3 md:grid-cols-2">
              {shownWeapons.map((w) => (
                <li key={w.slug} className="card flex items-start gap-3 p-4">
                  <input
                    id={`w-${w.slug}`}
                    type="checkbox"
                    className="mt-1"
                    checked={picked.includes(w.slug)}
                    disabled={!picked.includes(w.slug) && picked.length >= 3}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, w.slug] : picked.filter((s) => s !== w.slug))}
                  />
                  <label htmlFor={`w-${w.slug}`} className="block flex-1 cursor-pointer">
                    <span className="block font-medium">{w.name}</span>
                    <span className="block text-xs text-muted">
                      {w.type}
                      {w.tier ? ` · niveau ${w.tier}` : ''}
                      {w.automatic ? ' · automatique' : ''}
                    </span>
                    <span className="block text-sm text-dim">
                      {fmt(w.damage * w.pellets)} dégâts · {fmt(rpm(w))} coups/min · chargeur {fmt(w.magazine)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <SourceNote s={weapons.source} label="Armes" />
          </>
        ) : (
          !err && <Loading />
        ))}
      {kind === 'heists' &&
        (heists ? (
          <>
            {heists.heists.length === 0 && (
              <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">Aucun braquage à afficher.</p>
            )}
            <ul className="grid gap-3 md:grid-cols-2">
              {heists.heists.map((h) => (
                <li key={h.slug} className="card space-y-1 p-4">
                  <p className="font-medium">{h.name}</p>
                  <p className="text-xs text-muted">
                    {h.type}
                    {h.openSeconds ? ` · ouverture ${Math.round(h.openSeconds / 60)} min` : ''} · caméras {h.security.cameras} · alarmes{' '}
                    {h.security.alarms}
                  </p>
                  {h.description && <p className="text-sm text-dim">{h.description}</p>}
                  <p className="text-sm">
                    Butin garanti : {fmt(h.guaranteed.cash[0])} à {fmt(h.guaranteed.cash[1])} en espèces
                    {h.potential ? ` · potentiel jusqu’à ${fmt(h.potential)}` : ''}
                  </p>
                  {h.bestFind && <p className="text-xs text-muted">Meilleure trouvaille : {h.bestFind.name}</p>}
                  {h.possible.length > 0 && (
                    <p className="text-xs text-muted">
                      Possible :{' '}
                      {h.possible
                        .slice(0, 6)
                        .map((p) => p.name)
                        .join(', ')}
                      {h.possible.length > 6 ? '…' : ''}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <SourceNote s={heists.source} label="Braquages" />
          </>
        ) : (
          !err && <Loading />
        ))}
    </div>
  );
}

const TABS = [
  ['apercu', 'Aperçu'],
  ['serveurs', 'Serveurs'],
  ['actualites', 'Actualités'],
  ['savoir', 'Base de connaissances'],
] as const;

export function IntelCenter({ csrfToken }: { csrfToken: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('apercu');
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<Overview>('/api/intel', csrfToken);
    if (r.ok) {
      setData(r.data);
      setErr(null);
    } else setErr(r.message);
  }, [csrfToken]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <p className="text-sm text-dim">
        Informations publiques sur le jeu, fournies par{' '}
        <a href="https://metaforge.app/rob-run" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          MetaForge
        </a>{' '}
        et{' '}
        <a
          href="https://store.steampowered.com/app/4262460"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          Steam
        </a>
        . Aucune donnée de membre n’est envoyée à ces services.
      </p>
      <div role="tablist" aria-label="Sections" className="flex flex-wrap gap-2 border-b border-line pb-3">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            type="button"
            id={`tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`panel-${k}`}
            className={tab === k ? 'btn btn-primary !py-1.5' : 'btn !py-1.5'}
            onClick={() => setTab(k)}
          >
            {l}
          </button>
        ))}
      </div>
      {err && <ErrorBox message={err} onRetry={() => void load()} />}
      {!data && !err && <Loading label="Chargement des renseignements…" />}
      {data && (
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === 'apercu' && <Overview data={data} onChoose={() => setTab('serveurs')} />}
          {tab === 'serveurs' && (
            <Servers
              csrf={csrfToken}
              canManage={data.canManage}
              regions={data.servers.regions}
              types={data.servers.types}
              clan={data.clan}
              onChosen={() => void load()}
            />
          )}
          {tab === 'actualites' && <NewsList items={data.news.items} source={data.news.source} />}
          {tab === 'savoir' && <Knowledge csrf={csrfToken} />}
        </div>
      )}
    </div>
  );
}
