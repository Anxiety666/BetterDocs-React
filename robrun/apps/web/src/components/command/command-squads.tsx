'use client';

import { useState } from 'react';
import { GameIcon } from '../ui/game-icon';
import { SQUAD_BANNERS, squadBannerIcon } from '@robrun/core/src/command/squad-banners';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import type { CardMap } from '@robrun/core/src/identity/view';
import { CardAvatar, cardOf } from '../identity/card-bits';
import { MemberPicker, useGet } from './command-shared';

interface Squad {
  id: string;
  name: string;
  kind: 'PERMANENT' | 'TEMPORARY';
  objective: string;
  specialties: string[];
  active: boolean;
  expiresAt: string | null;
  leaderUserId: string | null;
  bannerKey: string | null;
  members: { userId: string; name: string; function: string }[];
  operations: { upcoming: number; done: number };
}
interface Draft {
  id: string | null;
  name: string;
  kind: 'PERMANENT' | 'TEMPORARY';
  objective: string;
  specialties: string;
  leaderUserId: string | null;
  bannerKey: string | null;
  members: { userId: string; name: string; function: string }[];
}
const EMPTY: Draft = {
  id: null,
  name: '',
  kind: 'PERMANENT',
  objective: '',
  specialties: '',
  leaderUserId: null,
  bannerKey: null,
  members: [],
};

export function CommandSquads({ csrfToken, canManage }: { csrfToken: string; canManage: boolean }) {
  const { data, error, loading, reload } = useGet<{ squads: Squad[]; cards?: CardMap }>('/api/command/squads');
  const fb = useFeedback();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!draft) return;
    setBusy(true);
    const r = await api<{ id: string }>(draft.id ? `/api/command/squads/${draft.id}` : '/api/command/squads', csrfToken, {
      method: draft.id ? 'PUT' : 'POST',
      json: {
        name: draft.name,
        kind: draft.kind,
        objective: draft.objective || undefined,
        specialties: draft.specialties
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        leaderUserId: draft.leaderUserId,
        bannerKey: draft.bannerKey,
        members: draft.members.map((m) => ({ userId: m.userId, function: m.function || undefined })),
      },
    });
    setBusy(false);
    if (r.ok) {
      fb.success(draft.id ? 'Escouade mise à jour.' : 'Escouade créée.');
      setDraft(null);
      void reload();
    } else fb.error(r.message);
  }
  async function archive(s: Squad) {
    if (
      !(await fb.confirm({
        title: `Archiver « ${s.name} » ?`,
        message: 'L’escouade disparaît des listes ; son historique d’opérations est conservé. Aucun droit ni rôle n’est modifié.',
        confirmLabel: 'Archiver',
      }))
    )
      return;
    const r = await api(`/api/command/squads/${s.id}`, csrfToken, { method: 'DELETE' });
    if (r.ok) {
      fb.success('Escouade archivée.');
      void reload();
    } else fb.error(r.message);
  }

  return (
    <section className="space-y-4" aria-label="Escouades">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-dim">
          Une escouade organise le clan (qui part avec qui, avec quel rôle sur le terrain). Elle ne donne{' '}
          <strong>aucun droit sur le site</strong> et ne change <strong>aucun rôle Discord</strong>.
        </p>
        {canManage && !draft && (
          <button type="button" className="btn" onClick={() => setDraft({ ...EMPTY })}>
            Nouvelle escouade
          </button>
        )}
      </div>

      {draft && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          aria-label={draft.id ? 'Modifier l’escouade' : 'Nouvelle escouade'}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-dim">
              Nom
              <input
                className="input mt-1 block w-full"
                required
                minLength={2}
                maxLength={40}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="text-xs text-dim">
              Durée
              <select
                className="input mt-1 block w-full"
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as Draft['kind'] })}
              >
                <option value="PERMANENT">Permanente</option>
                <option value="TEMPORARY">Temporaire</option>
              </select>
            </label>
            <label className="text-xs text-dim sm:col-span-2">
              Objectif
              <input
                className="input mt-1 block w-full"
                maxLength={300}
                value={draft.objective}
                onChange={(e) => setDraft({ ...draft, objective: e.target.value })}
              />
            </label>
            <label className="text-xs text-dim sm:col-span-2">
              Spécialités (séparées par des virgules)
              <input
                className="input mt-1 block w-full"
                maxLength={200}
                value={draft.specialties}
                onChange={(e) => setDraft({ ...draft, specialties: e.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend className="text-xs text-dim">Bannière (décorative : aucun droit, aucun rôle)</legend>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Bannière de l’escouade">
              {SQUAD_BANNERS.map((banner) => {
                const on = draft.bannerKey === banner.key;
                return (
                  <button
                    key={banner.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${banner.label} — ${banner.hint}`}
                    title={`${banner.label} — ${banner.hint}`}
                    className={`squad-banner-pick${on ? ' squad-banner-pick-on' : ''}`}
                    onClick={() => setDraft({ ...draft, bannerKey: on ? null : banner.key })}
                  >
                    <GameIcon id={banner.key} size={48} />
                  </button>
                );
              })}
            </div>
          </fieldset>
          <MemberPicker
            exclude={draft.members.map((m) => m.userId)}
            onPick={(m) => setDraft({ ...draft, members: [...draft.members, { userId: m.id, name: m.name, function: '' }] })}
          />
          {draft.members.length > 0 && (
            <ul className="space-y-2">
              {draft.members.map((m, i) => (
                <li key={m.userId} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-28 flex-1">{m.name}</span>
                  <input
                    className="input !py-1.5"
                    aria-label={`Fonction de ${m.name}`}
                    placeholder="Fonction (éclaireur…)"
                    maxLength={40}
                    value={m.function}
                    onChange={(e) =>
                      setDraft({ ...draft, members: draft.members.map((x, j) => (j === i ? { ...x, function: e.target.value } : x)) })
                    }
                  />
                  <label className="flex items-center gap-1 text-xs text-dim">
                    <input
                      type="radio"
                      name="leader"
                      checked={draft.leaderUserId === m.userId}
                      onChange={() => setDraft({ ...draft, leaderUserId: m.userId })}
                    />
                    Chef
                  </label>
                  <button
                    type="button"
                    className="btn-quiet btn !py-1 text-xs"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        leaderUserId: draft.leaderUserId === m.userId ? null : draft.leaderUserId,
                        members: draft.members.filter((_, j) => j !== i),
                      })
                    }
                  >
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button className="btn" disabled={busy || draft.name.trim().length < 2}>
              Enregistrer
            </button>
            <button type="button" className="btn-quiet btn" onClick={() => setDraft(null)}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {error && <ErrorBox message={error} onRetry={() => void reload()} />}
      {loading && !data && <Loading />}
      {data?.squads.length === 0 && (
        <Empty>Aucune escouade pour l’instant{canManage ? ' : créez la première pour répartir les rôles avant une opération.' : '.'}</Empty>
      )}
      {data && data.squads.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {data.squads.map((s) => (
            <li key={s.id} className="cc-deck p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="display flex items-center gap-2 text-lg">
                  <GameIcon id={squadBannerIcon(s.bannerKey)} size={44} className="squad-banner-card shrink-0" />
                  {s.name}
                </h3>
                <span className="cc-pill">{s.kind === 'PERMANENT' ? 'Permanente' : 'Temporaire'}</span>
              </div>
              {s.objective && <p className="mt-1 text-sm text-dim">{s.objective}</p>}
              {s.specialties.length > 0 && (
                <p className="mt-2 flex flex-wrap gap-1.5">
                  {s.specialties.map((x) => (
                    <span key={x} className="cc-pill">
                      {x}
                    </span>
                  ))}
                </p>
              )}
              <ul className="mt-3 space-y-1 text-sm">
                {s.members.map((m) => (
                  <li key={m.userId} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <CardAvatar card={cardOf(data.cards, m.userId)} name={m.name} size={24} />
                      {m.name}
                      {s.leaderUserId === m.userId && <span className="ml-2 text-xs text-[var(--u)]">chef</span>}
                    </span>
                    <span className="text-xs text-dim">{m.function}</span>
                  </li>
                ))}
                {s.members.length === 0 && <li className="text-dim">Aucun membre pour l’instant.</li>}
              </ul>
              <p className="mt-3 text-xs text-dim">
                {s.operations.upcoming} opération{s.operations.upcoming > 1 ? 's' : ''} à venir · {s.operations.done} passée
                {s.operations.done > 1 ? 's' : ''}
              </p>
              {canManage && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className="btn-quiet btn !py-1.5 text-sm"
                    onClick={() =>
                      setDraft({
                        id: s.id,
                        name: s.name,
                        kind: s.kind,
                        objective: s.objective,
                        specialties: s.specialties.join(', '),
                        leaderUserId: s.leaderUserId,
                        bannerKey: s.bannerKey,
                        members: s.members,
                      })
                    }
                  >
                    Modifier
                  </button>
                  <button type="button" className="btn-quiet btn !py-1.5 text-sm" onClick={() => void archive(s)}>
                    Archiver
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
