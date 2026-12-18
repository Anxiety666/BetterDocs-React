'use client';

import { useState } from 'react';
import {
  MISSION_PRIORITY_LABEL,
  MISSION_STATUSES,
  MISSION_STATUS_LABEL,
  type MissionStatus,
} from '@robrun/core/src/command/people-constants';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { MemberPicker, fmtWhen, useGet } from './command-shared';

interface Mission {
  id: string;
  title: string;
  description: string;
  status: MissionStatus;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  dueAt: string | null;
  assigneeUserId: string | null;
  assigneeName: string | null;
  blockedReason: string;
  checklist: { label: string; done: boolean }[];
  version: number;
  mine: boolean;
  overdue: boolean;
}
interface Detail {
  comments: { id: string; author: string; body: string; at: string }[];
  history: { id: string; actor: string; action: string; at: string }[];
}
const actionLabel = (a: string) => {
  if (a === 'created') return 'Créée';
  if (a === 'updated') return 'Modifiée';
  const m = /^status:(\w+)->(\w+)$/.exec(a);
  return m ? `${MISSION_STATUS_LABEL[m[1] as MissionStatus]} → ${MISSION_STATUS_LABEL[m[2] as MissionStatus]}` : a;
};

export function CommandMissions({ csrfToken, canManage }: { csrfToken: string; canManage: boolean }) {
  const [scope, setScope] = useState<'all' | 'mine'>(canManage ? 'all' : 'mine');
  const { data, error, loading, reload } = useGet<{ missions: Mission[] }>(`/api/command/missions?scope=${scope}`);
  const fb = useFeedback();
  const [open, setOpen] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<Mission | null>(null);
  const [reason, setReason] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', priority: 'NORMAL', due: '', assignee: null as { id: string; name: string } | null });

  async function move(m: Mission, status: MissionStatus, blockedReason?: string) {
    if (status === m.status) return;
    if (status === 'BLOCKED' && !blockedReason) {
      setBlocking(m);
      return;
    }
    const r = await api(`/api/command/missions/${m.id}`, csrfToken, {
      method: 'PATCH',
      json: { expectedVersion: m.version, status, ...(blockedReason ? { blockedReason } : {}) },
    });
    if (r.ok) {
      fb.success(`Mission déplacée : ${MISSION_STATUS_LABEL[status]}.`);
      setBlocking(null);
      setReason('');
    } else fb.error(r.message);
    void reload();
  }
  async function create() {
    const r = await api('/api/command/missions', csrfToken, {
      method: 'POST',
      json: { title: form.title, priority: form.priority, dueAtLocal: form.due || null, assigneeUserId: form.assignee?.id ?? null },
    });
    if (r.ok) {
      fb.success('Mission créée.');
      setCreating(false);
      setForm({ title: '', priority: 'NORMAL', due: '', assignee: null });
      void reload();
    } else fb.error(r.message);
  }

  const MissionCard = ({ m }: { m: Mission }) => (
    <li
      className="cc-card space-y-2"
      data-prio={m.priority}
      draggable={canManage || m.mine}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', m.id)}
    >
      <button
        type="button"
        className="block w-full text-left"
        aria-expanded={open === m.id}
        onClick={() => setOpen(open === m.id ? null : m.id)}
      >
        <span className="block text-sm font-medium">{m.title}</span>
        <span className="mt-1 flex flex-wrap gap-1.5">
          {m.priority !== 'NORMAL' && (
            <span className="cc-pill" data-tone={m.priority === 'URGENT' ? 'low' : m.priority === 'HIGH' ? 'partial' : undefined}>
              {MISSION_PRIORITY_LABEL[m.priority]}
            </span>
          )}
          {m.assigneeName && <span className="cc-pill">{m.assigneeName}</span>}
          {m.dueAt && (
            <span className="cc-pill" data-tone={m.overdue ? 'low' : undefined}>
              {m.overdue ? 'En retard · ' : ''}
              {fmtWhen(m.dueAt)}
            </span>
          )}
        </span>
        {m.status === 'BLOCKED' && m.blockedReason && <span className="mt-1 block text-xs text-signal">Bloquée : {m.blockedReason}</span>}
      </button>
      {(canManage || m.mine) && (
        <label className="block text-xs text-dim">
          Déplacer vers
          <select
            className="input mt-1 block w-full !py-1"
            value={m.status}
            onChange={(e) => void move(m, e.target.value as MissionStatus)}
            aria-label={`Changer le statut de ${m.title}`}
          >
            {MISSION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {MISSION_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      )}
      {open === m.id && <MissionDetail id={m.id} csrfToken={csrfToken} />}
    </li>
  );

  return (
    <section className="space-y-4" aria-label="Missions">
      <div className="flex flex-wrap items-center gap-3">
        {canManage && (
          <div role="group" aria-label="Portée" className="inline-flex overflow-hidden rounded-lg border border-line">
            {(['all', 'mine'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={scope === v}
                className={`px-3 py-1.5 text-sm ${scope === v ? 'bg-[var(--u-soft)] text-[var(--u)]' : 'text-dim'}`}
                onClick={() => setScope(v)}
              >
                {v === 'all' ? 'Toutes' : 'Les miennes'}
              </button>
            ))}
          </div>
        )}
        <p className="w-full flex-1 text-xs text-dim sm:w-auto">
          Une mission n’apporte jamais d’expérience : elle sert à s’organiser, pas à gagner des points.
        </p>
        {canManage && (
          <button type="button" className="btn" onClick={() => setCreating((v) => !v)}>
            Nouvelle mission
          </button>
        )}
      </div>

      {creating && (
        <form
          className="card grid gap-3 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="text-xs text-dim sm:col-span-2">
            Titre
            <input
              className="input mt-1 block w-full"
              required
              minLength={3}
              maxLength={120}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label className="text-xs text-dim">
            Priorité
            <select
              className="input mt-1 block w-full"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              {(['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const).map((p) => (
                <option key={p} value={p}>
                  {MISSION_PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-dim">
            Échéance (facultative)
            <input
              type="datetime-local"
              className="input mt-1 block w-full"
              value={form.due}
              onChange={(e) => setForm({ ...form, due: e.target.value })}
            />
          </label>
          <div className="sm:col-span-2">
            {form.assignee ? (
              <p className="text-sm">
                Confiée à <strong>{form.assignee.name}</strong>{' '}
                <button type="button" className="text-xs text-dim underline" onClick={() => setForm({ ...form, assignee: null })}>
                  changer
                </button>
              </p>
            ) : (
              <MemberPicker label="Confier à (facultatif)" onPick={(m) => setForm({ ...form, assignee: m })} />
            )}
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn" disabled={form.title.trim().length < 3}>
              Créer
            </button>
            <button type="button" className="btn-quiet btn" onClick={() => setCreating(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {blocking && (
        <form
          role="alertdialog"
          aria-label="Raison du blocage"
          className="card space-y-2 border-[var(--u-line)] p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void move(blocking, 'BLOCKED', reason.trim());
          }}
        >
          <label className="block text-sm">
            Qu’est-ce qui bloque « {blocking.title} » ?
            <input
              className="input mt-1 block w-full"
              required
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <button className="btn" disabled={!reason.trim()}>
              Marquer comme bloquée
            </button>
            <button type="button" className="btn-quiet btn" onClick={() => setBlocking(null)}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {error && <ErrorBox message={error} onRetry={() => void reload()} />}
      {loading && !data && <Loading />}
      {data?.missions.length === 0 && (
        <Empty>{scope === 'mine' ? 'Aucune mission ne vous est confiée.' : 'Aucune mission pour l’instant.'}</Empty>
      )}
      {data && data.missions.length > 0 && (
        <>
          <div className="cc-kanban" role="list" aria-label="Tableau des missions">
            {MISSION_STATUSES.map((st) => {
              const list = data.missions.filter((m) => m.status === st);
              return (
                <div
                  key={st}
                  className="cc-col"
                  role="listitem"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const id = e.dataTransfer.getData('text/plain');
                    const m = data.missions.find((x) => x.id === id);
                    if (m) void move(m, st);
                  }}
                >
                  <h3 className="mb-2 flex items-center justify-between text-sm font-medium">
                    {MISSION_STATUS_LABEL[st]}
                    <span className="cc-pill">{list.length}</span>
                  </h3>
                  <ul className="space-y-2">
                    {list.map((m) => (
                      <MissionCard key={m.id} m={m} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="cc-compact-only space-y-4">
            {MISSION_STATUSES.map((st) => {
              const list = data.missions.filter((m) => m.status === st);
              if (list.length === 0) return null;
              return (
                <div key={st}>
                  <h3 className="mb-2 text-sm font-medium">
                    {MISSION_STATUS_LABEL[st]} <span className="text-dim">({list.length})</span>
                  </h3>
                  <ul className="space-y-2">
                    {list.map((m) => (
                      <MissionCard key={m.id} m={m} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function MissionDetail({ id, csrfToken }: { id: string; csrfToken: string }) {
  const { data, loading, reload } = useGet<Detail>(`/api/command/missions/${id}`);
  const fb = useFeedback();
  const [text, setText] = useState('');
  async function send() {
    const r = await api(`/api/command/missions/${id}/comments`, csrfToken, { method: 'POST', json: { body: text } });
    if (r.ok) {
      setText('');
      void reload();
    } else fb.error(r.message);
  }
  if (loading && !data) return <Loading />;
  return (
    <div className="space-y-2 border-t border-line pt-2 text-xs">
      {data?.comments.map((c) => (
        <p key={c.id}>
          <strong>{c.author}</strong> : {c.body}
        </p>
      ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          className="input flex-1 !py-1"
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Ajouter un commentaire"
          placeholder="Commentaire"
        />
        <button className="btn !py-1" disabled={!text.trim()}>
          Envoyer
        </button>
      </form>
      {data && data.history.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 text-dim">Historique</summary>
          <ul className="space-y-1">
            {data.history.map((h) => (
              <li key={h.id} className="text-dim">
                {fmtWhen(h.at)} · {h.actor} · {actionLabel(h.action)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
