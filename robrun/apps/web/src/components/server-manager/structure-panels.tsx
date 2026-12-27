'use client';

import { useMemo, useState } from 'react';
import { Icon } from '../icons';
import { GameIcon } from '../ui/game-icon';
import { CHANNEL_KIND_ICON, MANAGER_STATE_ICON, ROLE_ACTION_ICON } from '@/lib/premium-art';
import { useFeedback } from '../feedback';
import { Empty } from '../ui/states';
import { Async, PanelHead, RiskBadge, dateFr, hexColor, newKey, useLoad, useManagerApi, type ChannelLite } from './common';

// ------------------------------------------------------------------------------------------------------------------ rôles

interface RoleRow {
  id: string;
  name: string;
  color: number;
  position: number;
  hoist: boolean;
  mentionable: boolean;
  managed: boolean;
  botRole: boolean;
  permissions: string;
  permissionList: { name: string; label: string; danger: 'normal' | 'sensible' | 'critique' }[];
  danger: 'normal' | 'sensible' | 'critique';
  isEveryone: boolean;
  protected: boolean;
  memberCount: number;
  youCanEdit: boolean;
  youCanAssign: boolean;
}
interface Preview {
  added: { label: string }[];
  removed: { label: string }[];
  danger: 'normal' | 'sensible' | 'critique';
  affectedMembers: number;
  warnings: string[];
}

export function RolesPanel({ csrf, canManage }: { csrf: string; canManage: boolean }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const state = useLoad(() => get<{ roles: RoleRow[]; youTop: number; botTop: number }>('roles/list'), []);
  const [sel, setSel] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#000000');
  const [busy, setBusy] = useState(false);

  const roles = useMemo(() => [...(state.data?.roles ?? [])].sort((a, b) => b.position - a.position), [state.data]);
  const role = roles.find((r) => r.id === sel) ?? null;
  const other = roles.find((r) => r.id === cmp) ?? null;

  async function create() {
    setBusy(true);
    const r = await post<{ ok: true }>('roles/create', { input: { name, color: parseInt(color.slice(1), 16) }, idempotencyKey: newKey() });
    setBusy(false);
    if (r.ok) {
      fb.success('Rôle créé (sans aucun droit).');
      setName('');
      await state.reload();
    } else fb.error(r.message);
  }
  async function remove(r: RoleRow) {
    const ok = await fb.confirm({
      title: `Supprimer le rôle « ${r.name} » ?`,
      message: `${r.memberCount} membre(s) perdront ce rôle. Action irréversible sur Discord.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    const res = await post('roles/delete', { roleId: r.id, confirmName: r.name, idempotencyKey: newKey() });
    if (res.ok) {
      fb.success('Rôle supprimé.');
      setSel(null);
      await state.reload();
    } else fb.error(res.message);
  }
  async function duplicate(r: RoleRow) {
    const res = await post('roles/duplicate', { roleId: r.id, idempotencyKey: newKey() });
    if (res.ok) {
      fb.success('Rôle dupliqué.');
      await state.reload();
    } else fb.error(res.message);
  }

  return (
    <section aria-labelledby="sm-roles">
      <PanelHead
        icon="shield"
        title="Rôles et permissions"
        hint="Hiérarchie, droits effectifs et comparaison. Le droit Administrateur n’est jamais accordé depuis le site."
      />
      <Async state={state}>
        {() => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div>
              <ul className="card divide-y divide-line p-0" aria-label="Rôles, du plus haut au plus bas">
                {roles.length === 0 && (
                  <li className="p-4">
                    <Empty>Aucun rôle.</Empty>
                  </li>
                )}
                {roles.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSel(r.id)}
                      aria-pressed={sel === r.id}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-panel ${sel === r.id ? 'bg-panel' : ''}`}
                    >
                      <span
                        className="size-3 shrink-0 rounded-full border border-line"
                        style={{ background: hexColor(r.color) }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{r.name}</span>
                      {r.protected && <span className="chip">Protégé</span>}
                      {r.managed && <span className="chip">Géré</span>}
                      <span className="text-xs tabular-nums text-dim">{r.memberCount}</span>
                      <RiskBadge level={r.danger} />
                    </button>
                  </li>
                ))}
              </ul>
              {canManage && (
                <form
                  className="card mt-3 flex flex-wrap items-end gap-2 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void create();
                  }}
                >
                  <label className="flex-1 text-sm">
                    <span className="mb-1 block text-dim">Nouveau rôle (sans droit)</span>
                    <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-dim">Couleur</span>
                    <input
                      type="color"
                      className="input !h-11 w-14 p-1"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      aria-label="Couleur du rôle"
                    />
                  </label>
                  <button className="btn btn-primary" disabled={busy || name.trim().length === 0}>
                    <Icon name="plus" className="size-4" /> Créer
                  </button>
                </form>
              )}
            </div>
            <div className="card p-4">
              {!role ? (
                <p className="text-sm text-dim">Choisissez un rôle pour voir ses droits effectifs, le comparer ou le modifier.</p>
              ) : (
                <RoleDetail
                  role={role}
                  other={other}
                  roles={roles}
                  canManage={canManage}
                  onCompare={setCmp}
                  cmp={cmp}
                  csrf={csrf}
                  onDone={() => void state.reload()}
                  onDuplicate={() => void duplicate(role)}
                  onDelete={() => void remove(role)}
                />
              )}
            </div>
          </div>
        )}
      </Async>
    </section>
  );
}

function RoleDetail({
  role,
  other,
  roles,
  canManage,
  cmp,
  onCompare,
  csrf,
  onDone,
  onDuplicate,
  onDelete,
}: {
  role: RoleRow;
  other: RoleRow | null;
  roles: RoleRow[];
  canManage: boolean;
  cmp: string | null;
  onCompare: (id: string | null) => void;
  csrf: string;
  onDone: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { post } = useManagerApi(csrf);
  const fb = useFeedback();
  const [nm, setNm] = useState(role.name);
  const [hoist, setHoist] = useState(role.hoist);
  const [mentionable, setMentionable] = useState(role.mentionable);
  const [preview, setPreview] = useState<Preview | null>(null);
  const editable = canManage && role.youCanEdit;

  async function save() {
    const r = await post('roles/update', { roleId: role.id, input: { name: nm, hoist, mentionable }, idempotencyKey: newKey() });
    if (r.ok) {
      fb.success('Rôle mis à jour.');
      onDone();
    } else fb.error(r.message);
  }
  async function previewSame() {
    const r = await post<{ preview: Preview }>('roles/preview', { roleId: role.id, permissions: role.permissions });
    if (r.ok) setPreview(r.data.preview);
    else fb.error(r.message);
  }
  const mine = new Set(role.permissionList.map((p) => p.name));
  const theirs = new Set(other?.permissionList.map((p) => p.name) ?? []);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="size-4 rounded-full border border-line" style={{ background: hexColor(role.color) }} aria-hidden="true" />
        <h3 className="font-display text-lg">{role.name}</h3>
        <RiskBadge level={role.danger} />
      </div>
      <p className="text-sm text-dim">
        <GameIcon id={ROLE_ACTION_ICON.hierarchie} size={24} className="mr-1.5 inline-block align-text-bottom" />
        Position {role.position} · {role.memberCount} membre(s) ·{' '}
        {role.youCanEdit ? 'vous pouvez le modifier' : 'vous ne pouvez pas le modifier (hiérarchie ou protection)'}
      </p>
      <div>
        <h4 className="mb-1.5 text-sm font-medium">Droits effectifs ({role.permissionList.length})</h4>
        <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
          {role.permissionList.length === 0 && <span className="text-sm text-dim">Aucun droit particulier.</span>}
          {role.permissionList.map((p) => (
            <span key={p.name} className={`chip ${p.danger === 'critique' ? 'text-signal' : p.danger === 'sensible' ? 'text-gold' : ''}`}>
              {p.danger !== 'normal' && <span aria-hidden="true">{p.danger === 'critique' ? '● ' : '◐ '}</span>}
              {p.label}
            </span>
          ))}
        </div>
      </div>
      {editable && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="block text-sm">
            <span className="mb-1 block text-dim">Nom</span>
            <input className="input w-full" value={nm} onChange={(e) => setNm(e.target.value)} maxLength={100} />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={hoist} onChange={(e) => setHoist(e.target.checked)} /> Afficher séparément dans la liste des
            membres
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={mentionable} onChange={(e) => setMentionable(e.target.checked)} /> Mentionnable par tous
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary">Enregistrer</button>
            <button type="button" className="btn" onClick={() => void previewSame()}>
              Mesurer l’impact
            </button>
            <button type="button" className="btn" onClick={onDuplicate}>
              Dupliquer
            </button>
            <button type="button" className="btn btn-danger" onClick={onDelete}>
              Supprimer
            </button>
          </div>
        </form>
      )}
      {preview && (
        <div className="rounded-lg border border-line p-3 text-sm" role="status">
          <p>
            {preview.affectedMembers} membre(s) concerné(s) · risque <RiskBadge level={preview.danger} />
          </p>
          {preview.warnings.map((w) => (
            <p key={w} className="mt-1 text-gold">
              {w}
            </p>
          ))}
        </div>
      )}
      <div>
        <label className="text-sm">
          <span className="mb-1 flex items-center gap-1.5 text-dim">
            <GameIcon id={ROLE_ACTION_ICON.comparaison} size={24} /> Comparer avec
          </span>
          <select className="input w-full" value={cmp ?? ''} onChange={(e) => onCompare(e.target.value || null)}>
            <option value="">— aucun —</option>
            {roles
              .filter((r) => r.id !== role.id)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
        </label>
        {other && (
          <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <h5 className="font-medium">Seulement « {role.name} »</h5>
              <ul className="mt-1 list-disc pl-5 text-dim">
                {role.permissionList
                  .filter((p) => !theirs.has(p.name))
                  .map((p) => (
                    <li key={p.name}>{p.label}</li>
                  ))}
              </ul>
            </div>
            <div>
              <h5 className="font-medium">Seulement « {other.name} »</h5>
              <ul className="mt-1 list-disc pl-5 text-dim">
                {other.permissionList
                  .filter((p) => !mine.has(p.name))
                  .map((p) => (
                    <li key={p.name}>{p.label}</li>
                  ))}
              </ul>
            </div>
          </div>
        )}
      </div>
      <MemberRoleForm csrf={csrf} role={role} />
    </div>
  );
}

/** Attribution d'un rôle à un membre : identifiant saisi (neuf chiffres ou plus) ; le serveur revérifie hiérarchie et droits. */
function MemberRoleForm({ csrf, role }: { csrf: string; role: RoleRow }) {
  const { post } = useManagerApi(csrf);
  const fb = useFeedback();
  const [id, setId] = useState('');
  if (!role.youCanAssign) return null;
  async function run(add: boolean) {
    const r = await post('roles/assign', { memberDiscordId: id.trim(), roleId: role.id, add, idempotencyKey: newKey() });
    if (r.ok) fb.success(add ? 'Rôle attribué.' : 'Rôle retiré.');
    else fb.error(r.message);
  }
  return (
    <div className="rounded-lg border border-line p-3">
      <h4 className="mb-2 flex items-center gap-2 text-sm font-medium">
        <GameIcon id={ROLE_ACTION_ICON.attribution} size={28} /> Attribuer ou retirer ce rôle
      </h4>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 text-sm">
          <span className="mb-1 block text-dim">Identifiant Discord du membre</span>
          <input className="input w-full" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} />
        </label>
        <button className="btn" disabled={!/^\d{17,20}$/.test(id.trim())} onClick={() => void run(true)}>
          Attribuer
        </button>
        <button className="btn" disabled={!/^\d{17,20}$/.test(id.trim())} onClick={() => void run(false)}>
          Retirer
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------- salons

interface ChannelRow extends ChannelLite {
  topic: string | null;
  nsfw: boolean;
  slowmode: number;
  userLimit: number;
  overwriteCount: number;
  protected: boolean;
  configured: boolean;
}

export function ChannelsPanel({ csrf }: { csrf: string }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const state = useLoad(() => get<{ channels: ChannelRow[]; canManage: boolean }>('channels/list'), []);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('text');
  const [parentId, setParentId] = useState('');
  const [drag, setDrag] = useState<string | null>(null);

  const all = useMemo(() => state.data?.channels ?? [], [state.data]);
  const canManageRows = state.data?.canManage ?? false;
  const cats = all.filter((c) => c.kind === 'category');
  const groups = useMemo(() => {
    const byParent = new Map<string | null, ChannelRow[]>();
    for (const c of all.filter((x) => x.kind !== 'category')) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
    return byParent;
  }, [all]);

  async function create() {
    const r = await post('channels/create', { input: { name, kind, ...(parentId ? { parentId } : {}) }, idempotencyKey: newKey() });
    if (r.ok) {
      fb.success('Salon créé.');
      setName('');
      await state.reload();
    } else fb.error(r.message);
  }
  /** Déposer un salon sur une catégorie : l'ordre complet est recalculé puis envoyé (le serveur revalide tout). */
  async function drop(channelId: string, targetParent: string | null) {
    const desired = all.map((c) => ({ id: c.id, parentId: c.id === channelId ? targetParent : c.parentId }));
    const r = await post('channels/reorder', { desired, idempotencyKey: newKey() });
    if (r.ok) {
      fb.success('Salon déplacé.');
      await state.reload();
    } else fb.error(r.message);
  }
  async function remove(c: ChannelRow) {
    const pv = await get<{ preview: { warnings?: string[]; messageHint?: string } }>('channels/delete-preview', { id: c.id });
    const ok = await fb.confirm({
      title: `Supprimer « ${c.name} » ?`,
      message: pv.ok ? 'Les messages de ce salon seront perdus. Une sauvegarde de la structure est conseillée avant.' : pv.message,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    const r = await post('channels/delete', { channelId: c.id, confirmName: c.name, idempotencyKey: newKey() });
    if (r.ok) {
      fb.success('Salon supprimé.');
      await state.reload();
    } else fb.error(r.message);
  }
  async function duplicate(c: ChannelRow) {
    const r = await post('channels/duplicate', { channelId: c.id, idempotencyKey: newKey() });
    if (r.ok) {
      fb.success('Salon dupliqué.');
      await state.reload();
    } else fb.error(r.message);
  }

  const row = (c: ChannelRow) => (
    <li
      key={c.id}
      draggable={canManageRows}
      onDragStart={() => setDrag(c.id)}
      onDragEnd={() => setDrag(null)}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2"
    >
      <span aria-hidden="true" className="cursor-grab text-dim">
        ⠿
      </span>
      <GameIcon id={CHANNEL_KIND_ICON[c.kind] ?? CHANNEL_KIND_ICON.text!} size={28} />
      <span className="min-w-[8rem] flex-1 truncate">{c.name}</span>
      {c.protected && <span className="chip">Protégé</span>}
      {c.configured && <span className="chip">Utilisé par le site</span>}
      <span className="flex items-center gap-1 text-xs text-dim">
        {c.overwriteCount > 0 && <GameIcon id={CHANNEL_KIND_ICON.override!} size={20} />}
        {c.overwriteCount} règle(s)
      </span>
      {canManageRows && (
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn !px-2 !py-1" onClick={() => void duplicate(c)}>
            Dupliquer
          </button>
          <button type="button" className="btn btn-danger !px-2 !py-1" onClick={() => void remove(c)}>
            Supprimer
          </button>
        </span>
      )}
    </li>
  );

  return (
    <section>
      <PanelHead
        icon="archive"
        title="Salons et catégories"
        hint="Glissez un salon sur une catégorie pour le déplacer. Chaque modification est revérifiée avec vos droits Discord et ceux du bot."
      />
      <Async state={state}>
        {(d) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              {!d.canManage && (
                <p className="rounded-lg border border-dashed border-line p-3 text-sm text-dim">
                  Lecture seule : il manque le droit « Gérer les salons » à vous ou au bot.
                </p>
              )}
              {[...cats, { id: '', name: 'Sans catégorie' } as ChannelRow].map((cat) => (
                <div
                  key={cat.id || 'none'}
                  className={`card p-0 ${drag ? 'ring-1 ring-dashed ring-line' : ''}`}
                  onDragOver={(e) => d.canManage && e.preventDefault()}
                  onDrop={() => drag && void drop(drag, cat.id || null)}
                >
                  <h3 className="flex items-center gap-2 border-b border-line px-3 py-2 text-sm font-medium">
                    <GameIcon id={CHANNEL_KIND_ICON.category!} size={28} /> {cat.name}
                  </h3>
                  <ul className="divide-y divide-line">{(groups.get(cat.id || null) ?? []).map(row)}</ul>
                  {(groups.get(cat.id || null) ?? []).length === 0 && <p className="px-3 py-2 text-sm text-dim">Déposez un salon ici.</p>}
                </div>
              ))}
            </div>
            {d.canManage && (
              <form
                className="card h-fit space-y-2 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void create();
                }}
              >
                <h3 className="font-display">Nouveau salon</h3>
                <input
                  className="input w-full"
                  placeholder="nom-du-salon"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  required
                  aria-label="Nom du salon"
                />
                <select className="input w-full" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">
                  <option value="text">Texte</option>
                  <option value="voice">Vocal</option>
                  <option value="announcement">Annonces</option>
                  <option value="forum">Forum</option>
                  <option value="category">Catégorie</option>
                </select>
                <select
                  className="input w-full"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  aria-label="Catégorie parente"
                >
                  <option value="">— sans catégorie —</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button className="btn btn-primary w-full" disabled={name.trim().length === 0}>
                  <Icon name="plus" className="size-4" /> Créer
                </button>
              </form>
            )}
          </div>
        )}
      </Async>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------------------- sauvegardes

interface Backup {
  id: string;
  label: string;
  kind: string;
  digest: string;
  createdAt: string;
  roles: number;
  channels: number;
}
interface Op {
  opId: string;
  kind: 'role' | 'channel';
  action: 'update' | 'create';
  name: string;
  risk: 'normal' | 'eleve';
  fields?: { field: string; from: unknown; to: unknown }[];
}

export function BackupsPanel({ csrf, canCreate, canRestore }: { csrf: string; canCreate: boolean; canRestore: boolean }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const state = useLoad(() => get<{ backups: Backup[] }>('backups/list'), []);
  const hist = useLoad(() => get<{ history: { id: string; action: string; actor: string | null; at: string }[] }>('backups/history'), []);
  const [label, setLabel] = useState('');
  const [sim, setSim] = useState<{ id: string; ops: Op[]; ignored: string[]; confirmPhrase: string | null } | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [phrase, setPhrase] = useState('');
  const [diff, setDiff] = useState<{ kind: string; change: string; name: string }[] | null>(null);
  const [importRefused, setImportRefused] = useState<string | null>(null);
  const [a, setA] = useState('');
  const [b, setB] = useState('');

  async function create() {
    const r = await post('backups/create', { label });
    if (r.ok) {
      fb.success('Sauvegarde créée (structure seulement : aucun membre, message ni secret).');
      setLabel('');
      await state.reload();
      await hist.reload();
    } else fb.error(r.message);
  }
  async function simulate(id: string) {
    const r = await get<{ ops: Op[]; ignored: string[]; confirmPhrase: string | null }>('backups/simulate', { id });
    if (r.ok) {
      setSim({ id, ...r.data });
      setChosen([]);
      setPhrase('');
    } else fb.error(r.message);
  }
  async function restore() {
    if (!sim) return;
    const r = await post<{ applied: string[]; failed: unknown[]; safetyBackupId: string | null }>('backups/restore', {
      backupId: sim.id,
      opIds: chosen,
      ...(phrase ? { confirmPhrase: phrase } : {}),
      idempotencyKey: newKey(),
    });
    if (r.ok) {
      fb.success(
        `${r.data.applied.length} opération(s) appliquée(s) ; ${r.data.failed.length} refusée(s). Une sauvegarde de sécurité a été créée.`,
      );
      setSim(null);
      await state.reload();
    } else fb.error(r.message);
  }
  async function compare() {
    const r = await get<{ diff: { kind: string; change: string; name: string }[] }>('backups/compare', { a, b });
    if (r.ok) setDiff(r.data.diff);
    else fb.error(r.message);
  }
  async function exportOne(id: string) {
    const r = await get<{ envelope: unknown }>('backups/export', { id });
    if (!r.ok) return fb.error(r.message);
    const url = URL.createObjectURL(new Blob([JSON.stringify(r.data.envelope, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `structure-${id.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  async function importFile(file: File) {
    try {
      const envelope: unknown = JSON.parse(await file.text());
      const r = await post('backups/import', { envelope, label: `Import ${file.name}`.slice(0, 80) });
      if (r.ok) {
        setImportRefused(null);
        fb.success('Sauvegarde importée.');
        await state.reload();
      } else {
        setImportRefused(r.message);
        fb.error(r.message);
      }
    } catch {
      const m = 'Fichier illisible : ce n’est pas une sauvegarde exportée par le site.';
      setImportRefused(m);
      fb.error(m);
    }
  }

  const needPhrase = sim?.confirmPhrase ?? null;
  return (
    <section>
      <PanelHead
        icon="archive"
        title="Sauvegardes de la structure"
        hint="Rôles, salons et réglages autorisés seulement. La restauration ne supprime jamais rien et passe par une simulation."
      />
      <Async state={state}>
        {(d) => (
          <div className="space-y-4">
            {canCreate && (
              <form
                className="card flex flex-wrap items-end gap-2 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void create();
                }}
              >
                <label className="flex-1 text-sm">
                  <span className="mb-1 block text-dim">Nom de la sauvegarde</span>
                  <input
                    className="input w-full"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
                <button className="btn btn-primary">Sauvegarder maintenant</button>
                <label className="btn cursor-pointer">
                  Importer
                  <input
                    type="file"
                    accept="application/json"
                    className="sr-only"
                    onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])}
                  />
                </label>
              </form>
            )}
            {importRefused && (
              <div role="alert" className="card flex items-start gap-3 border-signal/40 p-3">
                <GameIcon id={MANAGER_STATE_ICON.importRefuse} size={40} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-signal">Import refusé : rien n’a été enregistré</p>
                  <p className="text-dim">{importRefused}</p>
                </div>
                <button type="button" className="btn !px-2 !py-1" onClick={() => setImportRefused(null)}>
                  Fermer
                </button>
              </div>
            )}
            {d.backups.length === 0 ? (
              <Empty>Aucune sauvegarde pour l’instant.</Empty>
            ) : (
              <ul className="card divide-y divide-line p-0">
                {d.backups.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                    <GameIcon id={MANAGER_STATE_ICON.sauvegardeOk} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{x.label}</p>
                      <p className="text-xs text-dim">
                        {dateFr(x.createdAt)} · {x.roles} rôles · {x.channels} salons · {x.kind} · {x.digest.slice(0, 8)}
                      </p>
                    </div>
                    {canRestore && (
                      <button className="btn !py-1.5" onClick={() => void simulate(x.id)}>
                        Simuler la restauration
                      </button>
                    )}
                    <button className="btn !py-1.5" onClick={() => void exportOne(x.id)}>
                      Exporter
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {d.backups.length >= 2 && (
              <div className="card p-3">
                <h3 className="mb-2 flex items-center gap-2 font-display">
                  <GameIcon id={MANAGER_STATE_ICON.diff} size={32} /> Comparer deux configurations
                </h3>
                <div className="flex flex-wrap items-end gap-2">
                  {[
                    ['A', a, setA],
                    ['B', b, setB],
                  ].map(([l, v, set]) => (
                    <select
                      key={l as string}
                      className="input"
                      value={v as string}
                      onChange={(e) => (set as (s: string) => void)(e.target.value)}
                      aria-label={`Configuration ${l as string}`}
                    >
                      <option value="">Configuration {l as string}</option>
                      {d.backups.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                  ))}
                  <button className="btn" disabled={!a || !b} onClick={() => void compare()}>
                    Comparer
                  </button>
                </div>
                {diff && (
                  <ul className="mt-2 list-disc pl-5 text-sm">
                    {diff.length === 0 && <li>Aucune différence.</li>}
                    {diff.map((x, i) => (
                      <li key={i}>
                        {x.kind === 'role' ? 'Rôle' : 'Salon'} « {x.name} » :{' '}
                        {x.change === 'added' ? 'ajouté' : x.change === 'removed' ? 'retiré' : 'modifié'}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {sim && (
              <div className="card space-y-3 p-4" role="region" aria-label="Simulation de restauration">
                <h3 className="flex items-center gap-2 font-display">
                  <GameIcon id={MANAGER_STATE_ICON.simulation} size={32} /> Simulation : rien n’est encore modifié
                </h3>
                {sim.ops.length === 0 ? (
                  <p className="text-sm text-dim">Le serveur correspond déjà à cette sauvegarde.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {sim.ops.map((o) => (
                      <li key={o.opId} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="mt-1"
                          aria-label={`Appliquer : ${o.name}`}
                          checked={chosen.includes(o.opId)}
                          onChange={(e) => setChosen(e.target.checked ? [...chosen, o.opId] : chosen.filter((x) => x !== o.opId))}
                        />
                        <span>
                          {o.action === 'create' ? 'Recréer' : 'Réaligner'} {o.kind === 'role' ? 'le rôle' : 'le salon'} « {o.name} »{' '}
                          {o.risk === 'eleve' && <RiskBadge level="eleve" />}
                          {o.fields && (
                            <span className="block text-xs text-dim">
                              {o.fields.map((f) => `${f.field} : ${String(f.from)} → ${String(f.to)}`).join(' · ')}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {sim.ignored.length > 0 && <p className="text-xs text-dim">Ignorés par prudence : {sim.ignored.join(', ')}.</p>}
                {needPhrase && chosen.some((id) => sim.ops.find((o) => o.opId === id)?.risk === 'eleve') && (
                  <label className="block text-sm">
                    <span className="mb-1 block text-dim">Confirmation renforcée : saisissez « {needPhrase} »</span>
                    <input className="input w-full" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
                  </label>
                )}
                <div className="flex items-center gap-2">
                  <GameIcon id={MANAGER_STATE_ICON.restauration} size={28} />
                  <button className="btn btn-danger" disabled={chosen.length === 0} onClick={() => void restore()}>
                    Appliquer {chosen.length} opération(s)
                  </button>
                  <button className="btn" onClick={() => setSim(null)}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
            <details className="card p-3">
              <summary className="cursor-pointer py-3 font-display">Historique des modifications du site</summary>
              <Async state={hist}>
                {(h) => (
                  <ul className="mt-2 space-y-1 text-sm">
                    {h.history.length === 0 && <li className="text-dim">Aucune modification enregistrée.</li>}
                    {h.history.map((e) => (
                      <li key={e.id}>
                        <span className="tabular-nums text-dim">{dateFr(e.at)}</span> · {e.action.replace('server_manager.', '')} ·{' '}
                        {e.actor ?? 'système'}
                      </li>
                    ))}
                  </ul>
                )}
              </Async>
            </details>
          </div>
        )}
      </Async>
    </section>
  );
}
