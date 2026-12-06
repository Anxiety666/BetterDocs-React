'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { Icon } from './icons';
import { Modal } from './ui/modal';
import { ErrorBox, Loading } from './ui/states';

interface Tpl {
  key: 'membre' | 'capitaine' | 'fondateur';
  label: string;
  description: string;
  permissions: string[];
  defaults: string[];
  customized: boolean;
  version: number;
  roles: { id: string; name: string; matches: boolean }[];
}
interface Group {
  kind: string;
  label: string;
  permissions: { key: string; label: string; description: string; sensitive: boolean }[];
}
interface RoleOption {
  id: string;
  name: string;
  editable: boolean;
  position: number;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function TemplateCard({
  tpl,
  groups,
  roles,
  csrf,
  onChanged,
  onApplied,
}: {
  tpl: Tpl;
  groups: Group[];
  roles: RoleOption[];
  csrf: string;
  onChanged: (t: Tpl[]) => void;
  onApplied: () => void;
}) {
  const [draft, setDraft] = useState<string[]>(tpl.permissions);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [roleId, setRoleId] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirm, setConfirm] = useState(false);

  const dirty = !sameSet(draft, tpl.permissions);
  const isMembre = tpl.key === 'membre';
  const label = (k: string) => groups.flatMap((g) => g.permissions).find((p) => p.key === k)?.label ?? k;
  const target = roles.find((r) => r.id === roleId);

  async function save(perms: string[]) {
    setBusy(true);
    setNotice(null);
    const r = await api<{ templates: Tpl[] }>(`/api/admin/templates/${tpl.key}`, csrf, {
      method: 'PUT',
      json: { expectedVersion: tpl.version, permissions: perms },
    });
    setBusy(false);
    if (r.ok) {
      onChanged(r.data.templates);
      setNotice({ ok: true, text: 'Modèle enregistré. Aucun rôle n’a été modifié : appliquez-le explicitement à un rôle ci-dessous.' });
    } else setNotice({ ok: false, text: r.message });
  }

  async function applyNow() {
    setBusy(true);
    setNotice(null);
    const r = await api<{ templates: Tpl[]; role: { name: string } }>(`/api/admin/roles/${roleId}/template`, csrf, {
      method: 'POST',
      json: { template: tpl.key, mode },
    });
    setBusy(false);
    setConfirm(false);
    if (r.ok) {
      onChanged(r.data.templates);
      setNotice({ ok: true, text: `Modèle « ${tpl.label} » appliqué au rôle « ${r.data.role.name} ».` });
      setRoleId('');
      onApplied();
    } else setNotice({ ok: false, text: r.message });
  }

  return (
    <article className="card space-y-4 p-4 sm:p-5" aria-labelledby={`tpl-${tpl.key}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`tpl-${tpl.key}`} className="text-base font-black uppercase tracking-wide">
            {tpl.label}
          </h3>
          <p className="mt-1 text-sm text-dim">{tpl.description}</p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-xs ${tpl.customized ? 'border-gold/40 text-gold' : 'border-line text-dim'}`}>
          {tpl.customized ? 'Personnalisé' : 'Valeurs par défaut'}
        </span>
      </header>

      <fieldset className="space-y-3">
        <legend className="eyebrow">Permissions du modèle</legend>
        {groups.map((g) => {
          const items = isMembre && g.kind !== 'view' ? [] : g.permissions;
          if (items.length === 0) return null;
          return (
            <div key={g.kind}>
              <p className="mb-1 text-xs text-dim">{g.label}</p>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {items.map((p) => (
                  <li key={p.key}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={draft.includes(p.key)}
                        onChange={(e) => setDraft((d) => (e.target.checked ? [...d, p.key] : d.filter((x) => x !== p.key)))}
                      />
                      <span>
                        {p.label}
                        {p.sensitive && <span className="ml-1 text-xs text-gold">sensible</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {isMembre && (
          <p className="text-xs text-dim">
            Le modèle Membre ne contient que des droits de consultation : les droits d’écriture ne peuvent pas lui être ajoutés.
          </p>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={!dirty || busy} onClick={() => void save(draft)}>
          <Icon name="check" className="size-4" /> Enregistrer le modèle
        </button>
        <button type="button" className="btn" disabled={busy || sameSet(draft, tpl.defaults)} onClick={() => setDraft(tpl.defaults)}>
          <Icon name="refresh" className="size-4" /> Valeurs par défaut
        </button>
      </div>

      <div className="rounded-lg border border-line bg-panel-2/60 p-3">
        <p className="text-sm font-semibold">Rôles Discord rattachés</p>
        {tpl.roles.length === 0 ? (
          <p className="mt-1 text-sm text-dim">Aucun. Un rôle n’est rattaché que si vous lui appliquez ce modèle.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {tpl.roles.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <span>{r.name}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs ${r.matches ? 'border-ok/40 text-ok' : 'border-gold/40 text-gold'}`}
                >
                  {r.matches ? 'Conforme au modèle' : 'Différent du modèle'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <p className="text-sm font-semibold">Appliquer à un rôle Discord existant</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor={`tpl-role-${tpl.key}`} className="label">
              Rôle
            </label>
            <select id={`tpl-role-${tpl.key}`} className="input" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              <option value="">Choisir un rôle…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id} disabled={!r.editable}>
                  {r.name}
                  {r.editable ? '' : ' (hors de votre portée)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`tpl-mode-${tpl.key}`} className="label">
              Mode
            </label>
            <select
              id={`tpl-mode-${tpl.key}`}
              className="input"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'merge' | 'replace')}
            >
              <option value="merge">Ajouter au rôle</option>
              <option value="replace">Remplacer ses droits</option>
            </select>
          </div>
        </div>
        <button type="button" className="btn" disabled={!roleId || busy || dirty} onClick={() => setConfirm(true)}>
          Appliquer le modèle…
        </button>
        {dirty && <p className="hint">Enregistrez d’abord vos modifications du modèle.</p>}
        <p className="hint">
          Aucun rôle n’est créé sur Discord et aucun membre ne reçoit de rôle : seules les permissions du site associées à ce rôle changent.
        </p>
      </div>

      {notice && (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={`rounded-lg border p-3 text-sm ${notice.ok ? 'border-ok/40 bg-ok/10' : 'border-crimson/40 bg-crimson/10'}`}
        >
          {notice.text}
        </p>
      )}

      {confirm && target && (
        <Modal title="Confirmer l’application" labelId={`tpl-confirm-${tpl.key}`} onClose={() => setConfirm(false)}>
          <div className="space-y-4 text-sm">
            <p>
              {mode === 'replace' ? (
                <>
                  Les permissions du rôle <strong>{target.name}</strong> seront <strong>remplacées</strong> par celles du modèle{' '}
                  <strong>{tpl.label}</strong> ({tpl.permissions.length} permission{tpl.permissions.length > 1 ? 's' : ''}). Les droits en
                  trop seront retirés à tous ses membres.
                </>
              ) : (
                <>
                  Les permissions du modèle <strong>{tpl.label}</strong> seront <strong>ajoutées</strong> à celles du rôle{' '}
                  <strong>{target.name}</strong>. Aucun droit n’est retiré.
                </>
              )}
            </p>
            <ul className="list-disc pl-5 text-dim">
              {tpl.permissions.slice(0, 12).map((p) => (
                <li key={p}>{label(p)}</li>
              ))}
              {tpl.permissions.length > 12 && <li>… et {tpl.permissions.length - 12} autres</li>}
            </ul>
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" className="btn" onClick={() => setConfirm(false)} disabled={busy}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void applyNow()} disabled={busy}>
                {busy ? 'Application…' : 'Confirmer'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}

export function TemplatesAdmin({
  csrfToken,
  groups,
  roles,
  onApplied,
}: {
  csrfToken: string;
  groups: Group[];
  roles: RoleOption[];
  onApplied: () => void;
}) {
  const [templates, setTemplates] = useState<Tpl[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<{ templates: Tpl[] }>('/api/admin/templates', csrfToken);
    if (r.ok) {
      setError(null);
      setTemplates(r.data.templates);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <section aria-labelledby="modeles-titre" className="space-y-4">
      <div>
        <h2 id="modeles-titre" className="text-lg font-black uppercase tracking-wide">
          Modèles de permissions
        </h2>
        <p className="mt-1 text-sm text-dim">
          Trois modèles prêts à l’emploi (Membre, Capitaine, Fondateur), personnalisables. Un modèle ne s’applique jamais tout seul : vous
          l’associez vous-même à un rôle Discord qui existe déjà.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!templates && !error && <Loading label="Chargement des modèles…" />}
      {templates?.map((t) => (
        <TemplateCard
          key={`${t.key}-${t.version}`}
          tpl={t}
          groups={groups}
          roles={roles}
          csrf={csrfToken}
          onChanged={setTemplates}
          onApplied={onApplied}
        />
      ))}
    </section>
  );
}
