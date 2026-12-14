'use client';

import { useMemo, useState } from 'react';
import { Hint } from './hint';
import { Icon } from './icons';

interface PermissionDef {
  key: string;
  label: string;
  description: string;
  sensitive: boolean;
}
interface Group {
  kind: string;
  label: string;
  permissions: PermissionDef[];
}
interface Role {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  permissions: string[];
  editable: boolean;
}
interface UserHit {
  discordId: string;
  username: string;
  globalName: string | null;
  inGuild: boolean;
}
interface UserView {
  discordId: string;
  username: string;
  globalName: string | null;
  inGuild: boolean;
  isOwner: boolean;
  rolesVerifiedAt: string | null;
  roles: { id: string; name: string; color: number }[];
  permissions: { key: string; viaOwner: boolean; roleNames: string[] }[];
}

const hex = (c: number) => (c > 0 ? `#${(c & 0xffffff).toString(16).padStart(6, '0')}` : '#6b6a75');
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });

async function api<T>(url: string, csrf: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), 'x-csrf-token': csrf },
    });
    const body = (await res.json().catch(() => ({}))) as { message?: unknown };
    if (!res.ok) return { ok: false, message: typeof body.message === 'string' ? body.message : `Erreur ${res.status}` };
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, message: 'Le serveur est injoignable.' };
  }
}

export function PermissionsAdmin({
  initialRoles,
  groups,
  delegable,
  csrfToken,
}: {
  initialRoles: Role[];
  groups: Group[];
  delegable: string[];
  csrfToken: string;
}) {
  const [roles, setRoles] = useState<Role[]>(initialRoles);
  const [selectedId, setSelectedId] = useState<string | null>(initialRoles[0]?.id ?? null);
  const [draft, setDraft] = useState<string[]>(initialRoles[0]?.permissions ?? []);
  const [filter, setFilter] = useState('');
  const [permQuery, setPermQuery] = useState('');
  const [onlyGranted, setOnlyGranted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selected = roles.find((r) => r.id === selectedId) ?? null;
  const readOnly = selected ? !selected.editable : true;
  const dirty = selected ? !sameSet(draft, selected.permissions) : false;
  const visible = useMemo(() => roles.filter((r) => r.name.toLowerCase().includes(filter.trim().toLowerCase())), [roles, filter]);

  const matches = (p: Group['permissions'][number]) => {
    const q = permQuery.trim().toLowerCase();
    if (onlyGranted && !draft.includes(p.key)) return false;
    return !q || `${p.label} ${p.description} ${p.key}`.toLowerCase().includes(q);
  };
  const grantedCount = draft.length;
  const sensitiveKeys = new Set(groups.flatMap((g) => g.permissions.filter((p) => p.sensitive).map((p) => p.key)));
  const sensitiveCount = draft.filter((k) => sensitiveKeys.has(k)).length;

  function select(role: Role) {
    setSelectedId(role.id);
    setDraft(role.permissions);
    setNotice(null);
  }

  function toggle(key: string) {
    setDraft((d) => (d.includes(key) ? d.filter((k) => k !== key) : [...d, key]));
  }

  async function save() {
    if (!selected) return;
    setBusy(true);
    const r = await api<{ role: Role | null }>(`/api/admin/roles/${selected.id}/permissions`, csrfToken, {
      method: 'PUT',
      body: JSON.stringify({ permissions: draft }),
    });
    setBusy(false);
    if (!r.ok) return setNotice({ type: 'err', text: r.message });
    if (r.data.role) {
      const updated = r.data.role;
      setRoles((rs) => rs.map((x) => (x.id === updated.id ? updated : x)));
      setDraft(updated.permissions);
    }
    setNotice({ type: 'ok', text: 'Permissions enregistrées et journalisées.' });
  }

  async function syncRoles() {
    setBusy(true);
    const r = await api<{ roles: Role[] }>('/api/admin/roles/sync', csrfToken, { method: 'POST' });
    setBusy(false);
    if (!r.ok) return setNotice({ type: 'err', text: r.message });
    setRoles(r.data.roles);
    const still = r.data.roles.find((x) => x.id === selectedId) ?? r.data.roles[0] ?? null;
    setSelectedId(still?.id ?? null);
    setDraft(still?.permissions ?? []);
    setNotice({ type: 'ok', text: 'Rôles actualisés depuis Discord.' });
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        {/* Liste des rôles */}
        <section className="card flex max-h-[34rem] flex-col p-4" aria-labelledby="roles-titre">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="roles-titre" className="eyebrow">
              Rôles du serveur ({roles.length})
            </h2>
            <button
              type="button"
              className="btn !p-2"
              onClick={() => void syncRoles()}
              disabled={busy}
              title="Actualiser depuis Discord"
              aria-label="Actualiser les rôles depuis Discord"
            >
              <Icon name="refresh" className="size-4" />
            </button>
          </div>
          <label className="sr-only" htmlFor="role-filter">
            Filtrer les rôles
          </label>
          <input
            id="role-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrer…"
            maxLength={64}
            className="mb-3 w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm placeholder:text-dim"
          />
          <ul className="-mx-1 flex-1 space-y-1 overflow-y-auto px-1">
            {visible.length === 0 && (
              <li className="p-3 text-sm text-dim">
                Aucun rôle. Le bot n&apos;a peut-être pas encore synchronisé le serveur : utilisez le bouton d&apos;actualisation.
              </li>
            )}
            {visible.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => select(r)}
                  aria-pressed={r.id === selectedId}
                  className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${r.id === selectedId ? 'border-crimson/50 bg-crimson/10' : 'border-transparent hover:bg-panel-2'}`}
                >
                  <span
                    className="size-3 shrink-0 rounded-full ring-1 ring-white/10"
                    style={{ backgroundColor: hex(r.color) }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  {!r.editable && (
                    <span className="text-xs text-dim" title="Rôle égal ou supérieur au vôtre : lecture seule" aria-label="Lecture seule">
                      🔒
                    </span>
                  )}
                  <span className="rounded bg-panel-2 px-1.5 text-xs text-dim" title="Permissions accordées">
                    {r.permissions.length}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Matrice de permissions */}
        <section className="card p-6" aria-labelledby="matrice-titre">
          {selected ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="matrice-titre" className="text-xl font-semibold">
                    {selected.name}
                  </h2>
                  <p className="text-sm text-dim">
                    {grantedCount === 0
                      ? 'Aucun droit accordé : ce rôle ne donne accès à rien de plus.'
                      : `${grantedCount} droit${grantedCount > 1 ? 's' : ''} accordé${grantedCount > 1 ? 's' : ''}${sensitiveCount ? `, dont ${sensitiveCount} sensible${sensitiveCount > 1 ? 's' : ''}` : ''}.`}
                  </p>
                  <p className="font-mono text-xs text-dim">Rôle Discord · ID {selected.id}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {dirty && !readOnly && (
                    <>
                      <span className="text-sm text-gold" role="status">
                        Modifications non enregistrées
                      </span>
                      <button type="button" className="btn" onClick={() => setDraft(selected.permissions)} disabled={busy}>
                        Annuler
                      </button>
                    </>
                  )}
                  <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={!dirty || busy || readOnly}>
                    <Icon name="check" className="size-4" /> Enregistrer
                  </button>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <label htmlFor="perm-q" className="sr-only">
                  Chercher un droit
                </label>
                <input
                  id="perm-q"
                  type="search"
                  className="input min-h-11 max-w-xs flex-1 lg:min-h-9"
                  placeholder="Chercher un droit (ex. annonces, banque)"
                  value={permQuery}
                  onChange={(e) => setPermQuery(e.target.value)}
                />
                <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-9">
                  <input
                    type="checkbox"
                    className="size-4 accent-[#d92b3d]"
                    checked={onlyGranted}
                    onChange={(e) => setOnlyGranted(e.target.checked)}
                  />
                  Seulement les droits accordés
                </label>
              </div>

              <details className="mt-4 rounded-lg border border-line px-4 text-sm">
                <summary className="cursor-pointer select-none py-3 font-medium">Comment lire cet écran ?</summary>
                <ul className="space-y-1.5 pb-4 text-dim">
                  <li>
                    <strong className="text-fg">Cocher un droit</strong> l’accorde à tous les membres qui ont ce rôle Discord. Les droits
                    s’additionnent : un membre cumule ceux de tous ses rôles.
                  </li>
                  <li>
                    <strong className="text-fg">Rien ne change avant « Enregistrer »</strong>. Ensuite l’effet est immédiat (au plus
                    quelques secondes) et le changement est écrit dans le journal d’audit.
                  </li>
                  <li>
                    <strong className="text-fg">Droit grisé</strong> : vous ne pouvez pas accorder ce que vous n’avez pas vous-même, ni
                    modifier un rôle égal ou supérieur au vôtre. C’est une protection, pas un bug.
                  </li>
                  <li>
                    <strong className="text-fg">Droit « sensible »</strong> : il touche aux données d’autres membres ou à l’administration.
                    À réserver aux rôles de confiance ; jamais accordé automatiquement.
                  </li>
                  <li>
                    <strong className="text-fg">Conseil</strong> : commencez par les « packs recommandés » (droits non sensibles) puis
                    ajustez rôle par rôle.
                  </li>
                </ul>
              </details>

              {readOnly && (
                <p className="mt-4 rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm text-gold" role="note">
                  Ce rôle est égal ou supérieur à votre rôle le plus élevé : vous pouvez le consulter, pas le modifier.
                </p>
              )}
              <div className="mt-6 space-y-6">
                {groups
                  .map((g) => ({ g, list: g.permissions.filter(matches) }))
                  .filter((x) => x.list.length > 0)
                  .map(({ g, list }) => (
                    <fieldset key={g.kind}>
                      <legend className="eyebrow mb-2">{g.label}</legend>
                      <div className="space-y-2">
                        {list.map((p) => {
                          const allowed = delegable.includes(p.key);
                          return (
                            <label
                              key={p.key}
                              className={`flex items-start gap-3 rounded-lg border border-line bg-panel-2 p-3 ${allowed && !readOnly ? 'cursor-pointer hover:border-[#3a3a46]' : 'cursor-not-allowed opacity-55'}`}
                            >
                              <input
                                type="checkbox"
                                className="mt-1 size-4 accent-[#d92b3d]"
                                checked={draft.includes(p.key)}
                                disabled={!allowed || busy || readOnly}
                                onChange={() => toggle(p.key)}
                              />
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                                  {p.label}
                                  {p.sensitive && (
                                    <span className="rounded border border-gold/40 bg-gold/10 px-1.5 text-xs font-medium text-gold">
                                      Sensible
                                    </span>
                                  )}
                                  {p.sensitive && (
                                    <Hint label="permission sensible">
                                      Cette permission permet d’écrire, d’administrer ou de voir des données d’autres membres. Elle n’est
                                      jamais accordée automatiquement, elle est vérifiée en direct auprès de Discord à chaque action et
                                      chaque changement est journalisé. Ne l’accordez qu’aux rôles de confiance.
                                    </Hint>
                                  )}
                                </span>
                                <span className="block text-sm text-dim">{p.description}</span>
                                {!allowed && (
                                  <span className="block text-xs text-dim">
                                    Vous ne détenez pas ce droit : vous ne pouvez pas l’accorder.
                                  </span>
                                )}
                                <span className="sr-only">Identifiant technique : {p.key}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}
              </div>
            </>
          ) : (
            <p className="text-dim">Sélectionnez un rôle pour gérer ses permissions.</p>
          )}
          <div aria-live="polite" className="mt-4 min-h-6 text-sm">
            {notice && <p className={notice.type === 'ok' ? 'text-ok' : 'text-signal'}>{notice.text}</p>}
          </div>
        </section>
      </div>

      <UserInspector csrfToken={csrfToken} groups={groups} />
    </div>
  );
}

function UserInspector({ csrfToken, groups }: { csrfToken: string; groups: Group[] }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<UserHit[] | null>(null);
  const [view, setView] = useState<UserView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const labels = useMemo(() => new Map(groups.flatMap((g) => g.permissions.map((p) => [p.key, p.label] as const))), [groups]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    setView(null);
    const r = await api<{ users: UserHit[] }>(`/api/admin/users?q=${encodeURIComponent(q.trim())}`, csrfToken);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setHits(r.data.users);
  }

  async function inspect(id: string) {
    setBusy(true);
    setError(null);
    const r = await api<{ user: UserView }>(`/api/admin/users/${id}/permissions`, csrfToken);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setView(r.data.user);
  }

  return (
    <section className="card p-6" aria-labelledby="inspecteur-titre">
      <h2 id="inspecteur-titre" className="text-xl font-semibold">
        Permissions effectives d&apos;un membre
      </h2>
      <p className="mt-1 text-sm text-dim">Recherchez un membre (pseudo ou identifiant Discord) ayant déjà été vu par la plateforme.</p>
      <form onSubmit={(e) => void search(e)} className="mt-4 flex gap-2">
        <label htmlFor="user-q" className="sr-only">
          Pseudo ou identifiant Discord
        </label>
        <input
          id="user-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={64}
          placeholder="Pseudo ou identifiant Discord"
          className="min-w-0 flex-1 rounded-lg border border-line bg-ink px-3 py-2 text-sm placeholder:text-dim"
        />
        <button type="submit" className="btn" disabled={busy || !q.trim()}>
          <Icon name="search" className="size-4" /> Rechercher
        </button>
      </form>

      <div aria-live="polite" className="mt-3 text-sm">
        {error && <p className="text-signal">{error}</p>}
      </div>

      {hits && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {hits.length === 0 && <li className="text-sm text-dim">Aucun résultat.</li>}
          {hits.map((u) => (
            <li key={u.discordId}>
              <button type="button" className="btn !py-1.5" onClick={() => void inspect(u.discordId)}>
                {u.globalName ?? u.username} <span className="font-mono text-xs text-dim">@{u.username}</span>
                {!u.inGuild && <span className="rounded bg-crimson/20 px-1.5 text-xs text-signal">Hors serveur</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {view && (
        <div className="mt-6 rounded-lg border border-line bg-panel-2 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-lg font-semibold">
              {view.globalName ?? view.username} <span className="font-mono text-xs font-normal text-dim">ID {view.discordId}</span>
            </p>
            <p className="text-xs text-dim">
              Vérifié auprès de Discord : {view.rolesVerifiedAt ? dateFmt.format(new Date(view.rolesVerifiedAt)) : 'jamais'}
            </p>
          </div>
          {!view.inGuild && (
            <p className="mt-3 rounded border border-crimson/40 bg-crimson/10 p-2 text-sm">
              Ce membre n&apos;est plus sur le serveur : aucun accès.
            </p>
          )}
          {view.isOwner && (
            <p className="mt-3 rounded border border-gold/40 bg-gold/10 p-2 text-sm text-gold">
              Administrateur principal : toutes les permissions du catalogue.
            </p>
          )}
          <h3 className="eyebrow mt-4">Rôles</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {view.roles.length === 0 && <span className="text-sm text-dim">Aucun rôle.</span>}
            {view.roles.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: hex(r.color) }} aria-hidden="true" />
                {r.name}
              </span>
            ))}
          </div>
          <h3 className="eyebrow mt-4">Permissions effectives ({view.permissions.length})</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {view.permissions.length === 0 && <li className="text-sm text-dim">Aucune permission : accès refusé par défaut.</li>}
            {view.permissions.map((p) => (
              <li key={p.key} className="rounded border border-line bg-panel px-3 py-2">
                <p className="text-sm font-medium">{labels.get(p.key) ?? p.key}</p>
                <p className="text-xs text-dim">{p.viaOwner ? 'Administrateur principal' : `via ${p.roleNames.join(', ')}`}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
