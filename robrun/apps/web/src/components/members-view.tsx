'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MemberAvatar } from './member-avatar';
import { discordColorToHex } from './role-chip';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { ContributionsPanel } from './contributions-panel';
import { Icon } from './icons';
import { RoleChip } from './role-chip';
import { FramedAvatar } from './identity/player-card';
import type { CosmeticView } from '@robrun/core/src/identity/service';
import { Empty, ErrorBox, Loading } from './ui/states';

interface RoleDto {
  id: string;
  name: string;
  color: number;
}
interface MemberRow {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  robPseudo: string | null;
  roles: RoleDto[];
  inGuild: boolean;
  hasProfile: boolean;
  // Présents uniquement avec members.details.view
  discordId?: string;
  bio?: string | null;
  joinedGuildAt?: string | null;
  firstLoginAt?: string | null;
  lastLoginAt?: string | null;
  rolesVerifiedAt?: string | null;
  permissions?: { key: string; viaOwner: boolean; roleIds: string[] }[];
}
interface Page {
  members: MemberRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  details: boolean;
  roles: RoleDto[];
  cards?: Record<string, { appearance: { frame: CosmeticView }; level: number; title: string | null }>;
}

const BASIC_SORTS = [
  ['discord', 'Pseudo Discord'],
  ['rob', 'Pseudo ROB RUN'],
] as const;
const DETAIL_SORTS = [
  ['joined', "Date d'arrivée"],
  ['firstLogin', 'Première connexion au site'],
  ['lastLogin', 'Dernière connexion au site'],
] as const;

const Avatar = MemberAvatar;

function StatusBadges({ m }: { m: MemberRow }) {
  return (
    <span className="flex flex-wrap gap-1.5 text-xs">
      <span className={`rounded-full border px-2 py-0.5 ${m.inGuild ? 'border-ok/40 text-ok' : 'border-line text-dim'}`}>
        {m.inGuild ? 'Sur le serveur' : 'Parti du serveur'}
      </span>
      <span className={`rounded-full border px-2 py-0.5 ${m.hasProfile ? 'border-gold/40 text-gold' : 'border-line text-dim'}`}>
        {m.hasProfile ? 'Profil créé' : 'Jamais connecté au site'}
      </span>
    </span>
  );
}

function DetailPanel({
  id,
  csrf,
  labels,
  canContributions,
  onClose,
}: {
  id: string;
  csrf: string;
  labels: Record<string, string>;
  canContributions: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [member, setMember] = useState<MemberRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    let alive = true;
    void api<{ member: MemberRow }>(`/api/members/${id}`, csrf).then((r) => {
      if (!alive) return;
      if (r.ok) setMember(r.data.member);
      else setError(r.message);
    });
    return () => {
      alive = false;
    };
  }, [id, csrf]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="membre-titre"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="card m-auto max-h-[90vh] w-[min(40rem,calc(100vw-1.5rem))] overflow-y-auto !bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="membre-titre" className="text-lg font-display font-medium">
            Fiche du membre
          </h2>
          <button type="button" className="btn !p-2" aria-label="Fermer la fiche" onClick={() => ref.current?.close()}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        {error && (
          <div className="mt-4">
            <ErrorBox message={error} />
          </div>
        )}
        {!member && !error && <Loading />}
        {member && (
          <div className="mt-5 space-y-6">
            <div className="flex items-center gap-4">
              <Avatar src={member.avatarUrl} size={72} name={member.displayName} />
              <div className="min-w-0">
                <p className="truncate text-xl font-semibold">{member.displayName}</p>
                <p className="truncate text-sm text-dim">@{member.username}</p>
                <div className="mt-2">
                  <StatusBadges m={member} />
                </div>
              </div>
            </div>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-dim">Pseudo ROB RUN (déclaratif, non vérifié)</dt>
                <dd>{member.robPseudo ?? '—'}</dd>
              </div>
              {member.discordId !== undefined && (
                <>
                  <div>
                    <dt className="text-dim">Identifiant Discord</dt>
                    <dd className="font-mono">{member.discordId}</dd>
                  </div>
                  <div>
                    <dt className="text-dim">Arrivée sur le serveur</dt>
                    <dd>{formatDate(member.joinedGuildAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-dim">Première connexion au site</dt>
                    <dd>{member.firstLoginAt ? formatDate(member.firstLoginAt) : 'Jamais'}</dd>
                  </div>
                  <div>
                    <dt className="text-dim">Dernière connexion au site</dt>
                    <dd>{member.lastLoginAt ? formatDate(member.lastLoginAt) : 'Jamais'}</dd>
                  </div>
                  <div>
                    <dt className="text-dim">Rôles vérifiés auprès de Discord le</dt>
                    <dd>{formatDate(member.rolesVerifiedAt)}</dd>
                  </div>
                </>
              )}
            </dl>
            <p className="-mt-2 text-xs text-dim">
              La date de connexion concerne uniquement ce site : elle ne dit rien de la présence en ligne du membre sur Discord.
            </p>
            {member.bio && (
              <div>
                <h3 className="eyebrow">Présentation</h3>
                <p className="mt-2 whitespace-pre-line text-sm">{member.bio}</p>
              </div>
            )}
            <div>
              <h3 className="eyebrow">Rôles Discord</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {member.roles.length ? (
                  member.roles.map((r) => <RoleChip key={r.id} name={r.name} color={r.color} />)
                ) : (
                  <span className="text-sm text-dim">Aucun rôle.</span>
                )}
              </div>
            </div>
            <p className="flex flex-wrap gap-2 text-sm">
              <a className="btn btn-primary" href={`/membres/${member.id}`}>
                Ouvrir le profil complet
              </a>
            </p>
            {canContributions && (
              <p className="flex flex-wrap gap-2 text-sm">
                <a className="btn" href="/classement">
                  Classement des joueurs
                </a>
                <a className="btn" href="/finances">
                  Finances du clan
                </a>
              </p>
            )}
            {canContributions && <ContributionsPanel memberId={member.id} memberName={member.displayName} csrf={csrf} />}
            {member.permissions && (
              <div>
                <h3 className="eyebrow">Permissions effectives sur le site</h3>
                <p className="mt-1 text-xs text-dim">D&apos;après les derniers rôles connus ; elles sont recalculées à chaque action.</p>
                {member.permissions.length ? (
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {member.permissions.map((p) => (
                      <li key={p.key} className="rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm">
                        {labels[p.key] ?? p.key}
                        {p.viaOwner && <span className="ml-2 text-xs text-gold">administrateur principal</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-dim">Aucune permission.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}

export function MembersView({
  csrfToken,
  permissionLabels,
  canContributions,
}: {
  csrfToken: string;
  permissionLabels: Record<string, string>;
  canContributions: boolean;
}) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState<'present' | 'left' | 'all'>('present');
  const [usage, setUsage] = useState<'all' | 'profile' | 'never'>('all');
  const [sort, setSort] = useState('discord');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [debounced, setDebounced] = useState('');
  const seq = useRef(0);

  // Recherche instantanée : on attend 250 ms après la dernière frappe, puis on interroge le serveur.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    const params = new URLSearchParams({ status, usage, sort, dir, page: String(pageNo), pageSize: String(pageSize) });
    if (debounced) params.set('q', debounced);
    if (role) params.set('role', role);
    const r = await api<Page>(`/api/members?${params}`, csrfToken);
    if (mine !== seq.current) return; // une requête plus récente a pris le relais : celle-ci est périmée
    setLoading(false);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, debounced, role, status, usage, sort, dir, pageNo, pageSize]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const sorts = data?.details ? [...BASIC_SORTS, ...DETAIL_SORTS] : BASIC_SORTS;
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPageNo(1);
    };

  return (
    <div className="space-y-5">
      <form role="search" className="space-y-3" onSubmit={(e) => e.preventDefault()}>
        <div>
          <label htmlFor="m-q" className="sr-only">
            Rechercher un membre
          </label>
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dim" />
            <input
              id="m-q"
              type="search"
              className="input !pl-9"
              placeholder="Rechercher : pseudo Discord, nom affiché, pseudo ROB RUN"
              maxLength={64}
              value={q}
              onChange={(e) => reset(setQ)(e.target.value)}
              autoComplete="off"
              enterKeyHint="search"
            />
          </div>
        </div>
        {/* Rôles : un geste pour filtrer, sans ouvrir de menu (défilement horizontal sur téléphone). */}
        {(data?.roles.length ?? 0) > 0 && (
          <div role="group" aria-label="Filtrer par rôle" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <button
              type="button"
              aria-pressed={role === ''}
              className={`btn shrink-0 whitespace-nowrap ${role === '' ? '!border-[var(--u)] !bg-[var(--u-soft)]' : ''}`}
              onClick={() => reset(setRole)('')}
            >
              Tous
            </button>
            {(data?.roles ?? []).map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={role === r.id}
                className={`btn shrink-0 whitespace-nowrap ${role === r.id ? '!border-[var(--u)] !bg-[var(--u-soft)]' : ''}`}
                onClick={() => reset(setRole)(role === r.id ? '' : r.id)}
              >
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ background: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : '#8b8b93' }}
                />
                {r.name}
              </button>
            ))}
          </div>
        )}
        <details className="group text-sm">
          <summary className="inline-flex py-3 cursor-pointer list-none items-center gap-2 text-dim [&::-webkit-details-marker]:hidden">
            <Icon name="chevronRight" className="size-4 transition-transform group-open:rotate-90" />
            Plus de filtres et tri
            {(status !== 'present' || usage !== 'all' || sort !== 'discord' || dir !== 'asc') && (
              <span className="rounded-full bg-[var(--u-soft)] px-2 py-0.5 text-xs text-fg">actifs</span>
            )}
          </summary>
          <div className="card mt-2 grid gap-3 p-4 sm:grid-cols-3">
            <div>
              <label htmlFor="m-status" className="label">
                Statut sur le serveur
              </label>
              <select id="m-status" className="input" value={status} onChange={(e) => reset(setStatus)(e.target.value as typeof status)}>
                <option value="present">Présents</option>
                <option value="left">Partis</option>
                <option value="all">Tous</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-usage" className="label">
                Usage du site
              </label>
              <select id="m-usage" className="input" value={usage} onChange={(e) => reset(setUsage)(e.target.value as typeof usage)}>
                <option value="all">Tous</option>
                <option value="profile">Avec profil</option>
                <option value="never">Jamais connectés</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-sort" className="label">
                Trier par
              </label>
              <div className="flex gap-2">
                <select id="m-sort" className="input" value={sort} onChange={(e) => reset(setSort)(e.target.value)}>
                  {sorts.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn !px-3"
                  onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                  aria-label={`Ordre ${dir === 'asc' ? 'croissant' : 'décroissant'} : inverser`}
                  title="Inverser l'ordre"
                >
                  {dir === 'asc' ? '↑' : '↓'}
                </button>
              </div>
            </div>
          </div>
        </details>
      </form>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && <Loading label="Chargement des membres…" />}

      {data && (
        <section aria-busy={loading} aria-label="Résultats">
          <div className="mb-3 flex items-center justify-between gap-3 text-sm text-dim">
            <p aria-live="polite">
              {data.total.toLocaleString('fr-FR')} membre{data.total > 1 ? 's' : ''}
              {loading && ' · actualisation…'}
            </p>
            <label className="flex items-center gap-2">
              Par page
              <select className="input !w-auto !py-1" value={pageSize} onChange={(e) => reset(setPageSize)(Number(e.target.value))}>
                {[10, 25, 50, 100].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>

          {data.members.length === 0 ? (
            <Empty>Aucun membre ne correspond à ces critères.</Empty>
          ) : (
            <>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {data.members.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="da-player"
                      style={
                        { '--rar': discordColorToHex(m.roles.find((r) => r.color > 0)?.color ?? 0) ?? 'var(--u)' } as React.CSSProperties
                      }
                      onClick={() => setOpen(m.id)}
                    >
                      {/* Nom accessible = texte visible précédé de l'action (WCAG 2.5.3 : le texte visible doit faire partie du nom). */}
                      <span className="sr-only">Ouvrir la fiche de </span>
                      <span className="flex items-center gap-3">
                        {data.cards?.[m.id] ? (
                          <FramedAvatar src={m.avatarUrl} size={48} name={m.displayName} frame={data.cards[m.id]!.appearance.frame} />
                        ) : (
                          <Avatar src={m.avatarUrl} size={48} name={m.displayName} />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{m.displayName}</span>
                          <span className="block truncate text-xs text-dim">
                            @{m.username}
                            {m.robPseudo ? ` · ROB RUN : ${m.robPseudo}` : ''}
                          </span>
                          {data.cards?.[m.id] && (
                            <span className="block truncate text-xs text-dim">
                              Niveau {data.cards[m.id]!.level}
                              {data.cards[m.id]!.title ? ` · ${data.cards[m.id]!.title}` : ''}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        {m.roles.length === 0 && <span className="text-xs text-dim">Aucun rôle</span>}
                        {m.roles.slice(0, 3).map((r) => (
                          <RoleChip key={r.id} name={r.name} color={r.color} />
                        ))}
                        {m.roles.length > 3 && <span className="text-xs text-dim">+{m.roles.length - 3}</span>}
                      </span>
                      <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs text-dim">
                        <StatusBadges m={m} />
                        {data.details && m.joinedGuildAt && <span>Arrivé le {formatDate(m.joinedGuildAt)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3">
            <button type="button" className="btn" disabled={data.page <= 1 || loading} onClick={() => setPageNo((p) => Math.max(1, p - 1))}>
              <Icon name="chevronLeft" className="size-4" /> Précédent
            </button>
            <p className="text-sm text-dim">
              Page {data.page} / {data.pageCount}
            </p>
            <button type="button" className="btn" disabled={data.page >= data.pageCount || loading} onClick={() => setPageNo((p) => p + 1)}>
              Suivant <Icon name="chevronRight" className="size-4" />
            </button>
          </nav>
        </section>
      )}

      {open && (
        <DetailPanel
          id={open}
          csrf={csrfToken}
          labels={permissionLabels}
          canContributions={canContributions}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
