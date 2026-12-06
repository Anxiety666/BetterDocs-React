'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { IMPORTANCE_LABEL, IMPORTANCE_STYLE } from './announcement-card';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { RoleChip } from './role-chip';
import { Empty, ErrorBox, Loading } from './ui/states';

type Importance = 'INFO' | 'IMPORTANT' | 'URGENT';
type Status = 'active' | 'scheduled' | 'expired' | 'archived' | 'all';
interface Ann {
  id: string;
  title: string;
  content: string;
  importance: Importance;
  pinned: boolean;
  publishAt: string;
  expiresAt: string | null;
  archivedAt: string | null;
  status: Exclude<Status, 'all'>;
  version: number;
  author: string;
  updatedBy: string | null;
  roles: { id: string; name: string; missing: boolean }[];
}
interface Listing {
  announcements: Ann[];
  total: number;
  page: number;
  pageCount: number;
  can: { create: boolean; update: boolean; archive: boolean };
}
interface RoleOpt {
  id: string;
  name: string;
  color: number;
}

const TABS: [Status, string][] = [
  ['active', 'En cours'],
  ['scheduled', 'Programmées'],
  ['expired', 'Expirées'],
  ['archived', 'Archivées'],
  ['all', 'Toutes'],
];
const STATUS_LABEL = { active: 'En cours', scheduled: 'Programmée', expired: 'Expirée', archived: 'Archivée' } as const;

/** Date ISO -> valeur d'un champ datetime-local (heure locale du navigateur). */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string): string | null => (v ? new Date(v).toISOString() : null);

interface Draft {
  id: string | null;
  version: number;
  title: string;
  content: string;
  importance: Importance;
  pinned: boolean;
  publishAt: string;
  expiresAt: string;
  roleIds: string[];
}
const blank = (): Draft => ({
  id: null,
  version: 0,
  title: '',
  content: '',
  importance: 'INFO',
  pinned: false,
  publishAt: '',
  expiresAt: '',
  roleIds: [],
});

function Editor({
  draft,
  roles,
  csrf,
  onClose,
  onSaved,
}: {
  draft: Draft;
  roles: RoleOpt[];
  csrf: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fb = useFeedback();
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => ref.current?.showModal(), []);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const common = {
      title: d.title,
      content: d.content,
      importance: d.importance,
      pinned: d.pinned,
      publishAt: fromLocalInput(d.publishAt),
      expiresAt: fromLocalInput(d.expiresAt),
      roleIds: d.roleIds,
    };
    const r = d.id
      ? await api(`/api/announcements/manage/${d.id}`, csrf, {
          method: 'PATCH',
          json: { expectedVersion: d.version, ...common, publishAt: common.publishAt ?? undefined },
        })
      : await api('/api/announcements/manage', csrf, { method: 'POST', json: common });
    setBusy(false);
    if (r.ok) {
      fb.success(d.id ? 'Annonce modifiée.' : 'Annonce publiée sur le site.');
      onSaved();
      ref.current?.close();
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs) setErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    fb.error(r.message);
    if (r.status === 409) onSaved(); // la liste est rechargée pour montrer l'état actuel
  }

  const toggleRole = (id: string) => set('roleIds', d.roleIds.includes(id) ? d.roleIds.filter((x) => x !== id) : [...d.roleIds, id]);
  const err = (k: string) => errors[k];

  return (
    <dialog
      ref={ref}
      aria-labelledby="ann-edit-titre"
      onClose={onClose}
      className="card m-auto max-h-[92vh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto !bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <form onSubmit={(e) => void save(e)} className="space-y-5 p-6" noValidate>
        <div className="flex items-start justify-between gap-4">
          <h2 id="ann-edit-titre" className="text-lg font-black uppercase tracking-wide">
            {d.id ? "Modifier l'annonce" : 'Nouvelle annonce'}
          </h2>
          <button type="button" className="btn !p-2" aria-label="Fermer" onClick={() => ref.current?.close()}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <p className="flex items-start gap-2 rounded-lg border border-line bg-panel-2 p-3 text-xs text-dim">
          <Icon name="info" className="mt-0.5 size-4 shrink-0" />
          Cette annonce reste interne au site. Elle n&apos;est jamais envoyée sur Discord.
        </p>
        <div>
          <label htmlFor="a-title" className="label">
            Titre
          </label>
          <input
            id="a-title"
            className="input"
            value={d.title}
            maxLength={120}
            onChange={(e) => set('title', e.target.value)}
            aria-invalid={Boolean(err('title'))}
            required
          />
          {err('title') && <p className="hint !text-crimson">{err('title')}</p>}
        </div>
        <div>
          <label htmlFor="a-content" className="label">
            Contenu
          </label>
          <textarea
            id="a-content"
            className="input min-h-36"
            value={d.content}
            maxLength={5000}
            onChange={(e) => set('content', e.target.value)}
            aria-invalid={Boolean(err('content'))}
            required
          />
          <p className={err('content') ? 'hint !text-crimson' : 'hint'}>
            {err('content') ?? `${[...d.content].length} / 5000 caractères. Texte brut : aucune mise en forme HTML.`}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="a-imp" className="label">
              Niveau d&apos;importance
            </label>
            <select id="a-imp" className="input" value={d.importance} onChange={(e) => set('importance', e.target.value as Importance)}>
              {(Object.keys(IMPORTANCE_LABEL) as Importance[]).map((k) => (
                <option key={k} value={k}>
                  {IMPORTANCE_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-3 self-end pb-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-crimson)]"
              checked={d.pinned}
              onChange={(e) => set('pinned', e.target.checked)}
            />
            Épingler en haut de la liste
          </label>
          <div>
            <label htmlFor="a-pub" className="label">
              Publication
            </label>
            <input
              id="a-pub"
              type="datetime-local"
              className="input"
              value={d.publishAt}
              onChange={(e) => set('publishAt', e.target.value)}
              aria-invalid={Boolean(err('publishAt'))}
            />
            <p className={err('publishAt') ? 'hint !text-crimson' : 'hint'}>
              {err('publishAt') ?? 'Vide : publication immédiate. Une date future programme l’annonce.'}
            </p>
          </div>
          <div>
            <label htmlFor="a-exp" className="label">
              Expiration (facultative)
            </label>
            <input
              id="a-exp"
              type="datetime-local"
              className="input"
              value={d.expiresAt}
              onChange={(e) => set('expiresAt', e.target.value)}
              aria-invalid={Boolean(err('expiresAt'))}
            />
            <p className={err('expiresAt') ? 'hint !text-crimson' : 'hint'}>{err('expiresAt') ?? "Vide : l'annonce n'expire pas."}</p>
          </div>
        </div>
        <fieldset>
          <legend className="label">Visibilité par rôle Discord</legend>
          <p className="hint !mt-0 mb-2">
            Aucun rôle coché : visible de tous ceux qui peuvent consulter les annonces. Sinon : uniquement des détenteurs d&apos;au moins un
            rôle coché.
          </p>
          {err('roleIds') && <p className="hint !text-crimson">{err('roleIds')}</p>}
          <div className="grid max-h-44 gap-2 overflow-y-auto rounded-lg border border-line bg-ink p-3 sm:grid-cols-2">
            {roles.length === 0 && <p className="text-sm text-dim">Aucun rôle synchronisé.</p>}
            {roles.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-crimson)]"
                  checked={d.roleIds.includes(r.id)}
                  onChange={() => toggleRole(r.id)}
                />
                <RoleChip name={r.name} color={r.color} />
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-3">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Enregistrement…' : d.id ? 'Enregistrer' : 'Publier'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function AnnouncementsAdmin({ csrfToken, roles }: { csrfToken: string; roles: RoleOpt[] }) {
  const fb = useFeedback();
  const [status, setStatus] = useState<Status>('active');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    const r = await api<Listing>(`/api/announcements/manage?status=${status}&page=${page}&pageSize=20`, csrfToken);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, status, page]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function archive(a: Ann, archived: boolean) {
    const ok = await fb.confirm({
      title: archived ? "Archiver l'annonce ?" : "Restaurer l'annonce ?",
      message: archived
        ? `« ${a.title} » ne sera plus visible des membres. Elle reste consultable ici et peut être restaurée.`
        : `« ${a.title} » redeviendra visible selon ses dates et ses rôles ciblés.`,
      confirmLabel: archived ? 'Archiver' : 'Restaurer',
      danger: archived,
    });
    if (!ok) return;
    const r = await api(`/api/announcements/manage/${a.id}/archive`, csrfToken, {
      method: 'POST',
      json: { expectedVersion: a.version, archived },
    });
    if (r.ok) fb.success(archived ? 'Annonce archivée.' : 'Annonce restaurée.');
    else fb.error(r.message);
    void load();
  }

  const edit = (a: Ann) =>
    setEditing({
      id: a.id,
      version: a.version,
      title: a.title,
      content: a.content,
      importance: a.importance,
      pinned: a.pinned,
      publishAt: toLocalInput(a.publishAt),
      expiresAt: toLocalInput(a.expiresAt),
      roleIds: a.roles.filter((r) => !r.missing).map((r) => r.id),
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filtrer par état" className="flex flex-wrap gap-2">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={status === k}
              className={`btn !py-1.5 ${status === k ? '!border-crimson/60 !bg-crimson/10' : ''}`}
              onClick={() => {
                setStatus(k);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {data?.can.create && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing(blank())}>
            <Icon name="plus" className="size-4" /> Nouvelle annonce
          </button>
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && <Loading />}
      {data?.announcements.length === 0 && <Empty>Aucune annonce dans cet état.</Empty>}
      {data && (
        <ul className="space-y-3">
          {data.announcements.map((a) => (
            <li key={a.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full border px-2 py-0.5 font-semibold ${IMPORTANCE_STYLE[a.importance]}`}>
                  {IMPORTANCE_LABEL[a.importance]}
                </span>
                <span className="rounded-full border border-line px-2 py-0.5">{STATUS_LABEL[a.status]}</span>
                {a.pinned && (
                  <span className="inline-flex items-center gap-1 text-gold">
                    <Icon name="pin" className="size-3.5" /> Épinglée
                  </span>
                )}
                <span className="text-dim">
                  Publication {formatDate(a.publishAt)}
                  {a.expiresAt && ` · expire ${formatDate(a.expiresAt)}`} · par {a.author}
                  {a.updatedBy && ` · modifiée par ${a.updatedBy}`}
                </span>
              </div>
              <h3 className="mt-2 font-bold">{a.title}</h3>
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-dim">{a.content}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-dim">
                <span>Visible par :</span>
                {a.roles.length === 0 ? (
                  <span className="text-fg">tous les lecteurs d&apos;annonces</span>
                ) : (
                  a.roles.map((r) =>
                    r.missing ? (
                      <span key={r.id} className="rounded-full border border-dashed border-line px-2 py-0.5">
                        Rôle supprimé
                      </span>
                    ) : (
                      <RoleChip key={r.id} name={r.name} color={roles.find((x) => x.id === r.id)?.color ?? 0} />
                    ),
                  )
                )}
              </div>
              {(data.can.update || data.can.archive) && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {data.can.update && !a.archivedAt && (
                    <button type="button" className="btn !py-1.5" onClick={() => edit(a)}>
                      <Icon name="edit" className="size-4" /> Modifier
                    </button>
                  )}
                  {data.can.archive && (
                    <button type="button" className="btn !py-1.5" onClick={() => void archive(a, !a.archivedAt)}>
                      <Icon name="archive" className="size-4" /> {a.archivedAt ? 'Restaurer' : 'Archiver'}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data !== null && data.pageCount > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
          <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <Icon name="chevronLeft" className="size-4" /> Précédent
          </button>
          <p className="text-sm text-dim">
            Page {data.page} / {data.pageCount}
          </p>
          <button type="button" className="btn" disabled={page >= data.pageCount} onClick={() => setPage((p) => p + 1)}>
            Suivant <Icon name="chevronRight" className="size-4" />
          </button>
        </nav>
      )}
      {editing && <Editor draft={editing} roles={roles} csrf={csrfToken} onClose={() => setEditing(null)} onSaved={() => void load()} />}
    </div>
  );
}
