'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { ErrorBox, Loading } from './ui/states';

type ParamValue = string | number | boolean;
interface ParamSpec {
  name: string;
  label: string;
  help?: string;
  type: 'time' | 'weekday' | 'int' | 'amount' | 'bool' | 'select';
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
}
interface RunItem {
  id: string;
  automationKey: string;
  label: string;
  kind: 'SCHEDULED' | 'TEST';
  status: 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED';
  scheduledFor: string;
  sentAt: string | null;
  attempts: number;
  error: { code: string; label: string } | null;
}
interface Card {
  key: string;
  group: string;
  groupLabel: string;
  label: string;
  description: string;
  schedule: 'daily' | 'weekly' | 'interval';
  params: ParamSpec[];
  roles: 'none' | 'optional' | 'required';
  rolesLabel: string | null;
  mentionRole: boolean;
  publicData: boolean;
  mentions: boolean;
  privateToRoles: boolean;
  enabled: boolean;
  channelId: string | null;
  roleIds: string[];
  values: Record<string, ParamValue>;
  nextRunAt: string | null;
  lastRun: RunItem | null;
  lastError: { code: string; label: string } | null;
}
interface Goal {
  id: string;
  scope: 'ROLE' | 'COLLECTIVE';
  roleId: string | null;
  period: 'WEEK' | 'MONTH' | 'SESSION';
  targetAmount: string;
  active: boolean;
}
interface Incident {
  id: string;
  label: string;
  status: 'OPEN' | 'RESOLVED';
  openedAt: string;
  resolvedAt: string | null;
  detail: string | null;
}
interface Snapshot {
  canManage: boolean;
  canGoals: boolean;
  available: boolean;
  cards: Card[];
  channels: { id: string; name: string; botCanPost: boolean }[];
  suitable: Record<string, string[]>;
  roles: { id: string; name: string }[];
  goals: Goal[];
  incidents: { open: number; items: Incident[] };
  failures: number;
}
interface RunPage {
  items: RunItem[];
  total: number;
  page: number;
  pageSize: number;
}
interface Preview {
  title: string;
  description: string;
  fields: { name: string; value: string }[];
}

const WEEKDAYS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const STATUS = { PENDING: 'En attente', SENT: 'Envoyée', SKIPPED: 'Ignorée', FAILED: 'En échec' } as const;
const PERIOD = { WEEK: 'Semaine', MONTH: 'Mois', SESSION: 'Session de jeu' } as const;

function ParamField({
  spec,
  value,
  disabled,
  onChange,
}: {
  spec: ParamSpec;
  value: ParamValue;
  disabled: boolean;
  onChange: (v: ParamValue) => void;
}) {
  const id = `p-${spec.name}-${Math.abs(spec.label.length * 31)}`;
  if (spec.type === 'bool')
    return (
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={value === true} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <span>
          {spec.label}
          {spec.help && <span className="hint block">{spec.help}</span>}
        </span>
      </label>
    );
  return (
    <div>
      <label htmlFor={id} className="label">
        {spec.label}
      </label>
      {spec.type === 'weekday' || spec.type === 'select' ? (
        <select
          id={id}
          className="input"
          disabled={disabled}
          value={String(value)}
          onChange={(e) => onChange(spec.type === 'weekday' ? Number(e.target.value) : e.target.value)}
        >
          {(spec.type === 'weekday' ? WEEKDAYS.slice(1).map((l, i) => ({ value: String(i + 1), label: l })) : (spec.options ?? [])).map(
            (o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ),
          )}
        </select>
      ) : spec.type === 'time' ? (
        <input id={id} className="input" type="time" disabled={disabled} value={String(value)} onChange={(e) => onChange(e.target.value)} />
      ) : spec.type === 'int' ? (
        <input
          id={id}
          className="input"
          type="number"
          inputMode="numeric"
          min={spec.min}
          max={spec.max}
          disabled={disabled}
          value={String(value)}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        />
      ) : (
        <input
          id={id}
          className="input"
          inputMode="numeric"
          disabled={disabled}
          value={String(value)}
          placeholder="Aucun seuil"
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 16))}
        />
      )}
      {spec.help && <p className="hint">{spec.help}</p>}
    </div>
  );
}

function AutomationCard({ card, snap, csrfToken, onChanged }: { card: Card; snap: Snapshot; csrfToken: string; onChanged: () => void }) {
  const fb = useFeedback();
  const [enabled, setEnabled] = useState(card.enabled);
  const [channelId, setChannelId] = useState(card.channelId ?? '');
  const [roleIds, setRoleIds] = useState<string[]>(card.roleIds);
  const [values, setValues] = useState<Record<string, ParamValue>>(card.values);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const can = snap.canManage;
  const suitable = new Set(snap.suitable[card.key] ?? []);
  const dirty =
    enabled !== card.enabled ||
    channelId !== (card.channelId ?? '') ||
    roleIds.join() !== card.roleIds.join() ||
    JSON.stringify(values) !== JSON.stringify(card.values);
  const needsRoles = card.roles === 'required';

  async function save() {
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}`, csrfToken, {
      method: 'PUT',
      json: { enabled, channelId: channelId || null, ...(card.roles !== 'none' ? { roleIds } : {}), params: values },
    });
    setBusy(false);
    if (r.ok) {
      fb.success(enabled ? 'Automatisation enregistrée et activée.' : 'Automatisation enregistrée (désactivée).');
      onChanged();
    } else fb.error(r.message);
  }
  async function showPreview() {
    const r = await api<Preview>(`/api/admin/automation/${card.key}/preview`, csrfToken);
    if (r.ok) setPreview(r.data);
    else fb.error(r.message);
  }
  async function test() {
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}/test`, csrfToken, {
      method: 'POST',
      json: { channelId: channelId || null, ...(card.roles !== 'none' ? { roleIds } : {}) },
    });
    setBusy(false);
    if (r.ok) fb.success('Message de test envoyé.');
    else fb.error(r.message);
  }
  async function retry() {
    setBusy(true);
    const r = await api<{ retried: number }>(`/api/admin/automation/${card.key}/retry`, csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (r.ok) fb.success(r.data.retried > 0 ? `${r.data.retried} exécution(s) relancée(s).` : 'Rien à relancer.');
    else fb.error(r.message);
    onChanged();
  }

  return (
    <details className="rounded-lg border border-line" open={card.lastError !== null || undefined}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        <span className="font-medium">{card.label}</span>
        <span className={card.enabled ? 'text-sm text-fg' : 'text-sm text-dim'}>{card.enabled ? 'Activée' : 'Désactivée'}</span>
        {card.lastError && <span className="text-sm text-signal">{card.lastError.label}</span>}
        {card.nextRunAt && <span className="ml-auto text-xs text-dim">Prochaine : {formatDate(card.nextRunAt)}</span>}
      </summary>
      <div className="space-y-4 border-t border-line px-4 py-4">
        <p className="text-sm text-dim">{card.description}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`ch-${card.key}`} className="label">
              Salon Discord
            </label>
            <select
              id={`ch-${card.key}`}
              className="input"
              disabled={!can || busy}
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
            >
              <option value="">Aucun salon</option>
              {snap.channels.map((c) => (
                <option key={c.id} value={c.id} disabled={!suitable.has(c.id) && c.id !== channelId}>
                  #{c.name}
                  {!c.botCanPost ? ' — droits du bot manquants' : !suitable.has(c.id) ? ' — ne convient pas (visibilité)' : ''}
                </option>
              ))}
            </select>
            <p className="hint">
              {card.publicData
                ? 'Informations publiques du jeu uniquement (aucune donnée du clan) : salon public, privé ou d’annonces, dès que le bot peut y publier. Rien n’est republié automatiquement vers d’autres serveurs.'
                : card.privateToRoles
                  ? 'Le salon doit être visible des seuls rôles rappelés.'
                  : 'Le salon doit être visible des seuls rôles autorisés à consulter ces informations ; le bot le revérifie à chaque envoi.'}
            </p>
            {!snap.available && <p className="hint !text-gold">Discord injoignable : la liste des salons est incomplète.</p>}
          </div>
          {card.roles !== 'none' && (
            <fieldset>
              <legend className="label">{card.rolesLabel ?? 'Rôles concernés'}</legend>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-line p-2">
                {snap.roles.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      disabled={!can || busy}
                      checked={roleIds.includes(r.id)}
                      onChange={(e) =>
                        setRoleIds(e.target.checked ? (card.mentionRole ? [r.id] : [...roleIds, r.id]) : roleIds.filter((x) => x !== r.id))
                      }
                    />
                    {r.name}
                  </label>
                ))}
              </div>
              {card.mentionRole && (
                <p className="hint">
                  Ce rôle est mentionné dans l’alerte (jamais @everyone). Il doit être mentionnable, ou le bot doit pouvoir le mentionner.
                </p>
              )}
              {card.mentions && <p className="hint">Les membres concernés sont mentionnés par leur nom, jamais @everyone ni un rôle.</p>}
            </fieldset>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {card.params.map((spec) => (
            <ParamField
              key={spec.name}
              spec={spec}
              value={values[spec.name] ?? ''}
              disabled={!can || busy}
              onChange={(v) => setValues({ ...values, [spec.name]: v })}
            />
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            disabled={!can || busy || !channelId || (needsRoles && roleIds.length === 0)}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Activer cette automatisation
          {(!channelId || (needsRoles && roleIds.length === 0)) && (
            <span className="hint">(choisissez d’abord un salon{needsRoles ? ' et des rôles' : ''})</span>
          )}
        </label>
        {card.lastRun && (
          <p className="text-xs text-dim">
            Dernière exécution : {STATUS[card.lastRun.status]} — {formatDate(card.lastRun.sentAt ?? card.lastRun.scheduledFor)}
            {card.lastRun.error ? ` — ${card.lastRun.error.label}` : ''}
          </p>
        )}
        {preview && (
          <div className="space-y-1 rounded-md border border-line bg-raised p-3 text-sm" aria-label="Aperçu du message">
            <p className="font-medium">{preview.title}</p>
            {preview.description && <p className="whitespace-pre-line text-dim">{preview.description}</p>}
            {preview.fields.map((f) => (
              <p key={f.name}>
                <span className="text-dim">{f.name} : </span>
                {f.value}
              </p>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className="btn !py-1" onClick={() => void showPreview()}>
            Prévisualiser
          </button>
          {can && (
            <button type="button" className="btn !py-1" disabled={busy || !channelId} onClick={() => void test()}>
              Envoyer un test
            </button>
          )}
          {can && card.lastError && (
            <button type="button" className="btn !py-1" disabled={busy} onClick={() => void retry()}>
              Relancer les échecs
            </button>
          )}
          {can && (
            <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={() => void save()}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          )}
        </div>
      </div>
    </details>
  );
}

function Goals({ snap, csrfToken, onChanged }: { snap: Snapshot; csrfToken: string; onChanged: () => void }) {
  const fb = useFeedback();
  const [scope, setScope] = useState<'ROLE' | 'COLLECTIVE'>('ROLE');
  const [roleId, setRoleId] = useState('');
  const [period, setPeriod] = useState<'WEEK' | 'MONTH' | 'SESSION'>('WEEK');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const roleName = (id: string | null) => snap.roles.find((r) => r.id === id)?.name ?? 'Rôle supprimé';
  const active = snap.goals.filter((g) => g.active);

  async function add() {
    setBusy(true);
    const r = await api('/api/admin/automation/goals', csrfToken, {
      method: 'PUT',
      json: { scope, roleId: scope === 'ROLE' ? roleId : null, period, targetAmount: amount },
    });
    setBusy(false);
    if (r.ok) {
      fb.success('Objectif enregistré.');
      setAmount('');
      onChanged();
    } else fb.error(r.message);
  }
  async function stop(id: string) {
    setBusy(true);
    const r = await api(`/api/admin/automation/goals/${id}/deactivate`, csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (r.ok) onChanged();
    else fb.error(r.message);
  }

  return (
    <section className="card space-y-4 p-6" aria-labelledby="objectifs-titre">
      <div>
        <h2 id="objectifs-titre" className="text-lg font-display font-medium">
          Objectifs de contribution
        </h2>
        <p className="mt-1 text-sm text-dim">
          Un montant à rapporter par rôle, ou pour tout le clan, sur la semaine, le mois ou la session de jeu. Ce sont des repères de suivi
          : aucune sanction, aucun retrait et aucun changement de rôle n’en découle. Les totaux ne comptent que la session active.
        </p>
      </div>
      {active.length === 0 ? (
        <p className="text-sm text-dim">Aucun objectif défini.</p>
      ) : (
        <ul className="space-y-1.5">
          {active.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line px-3 py-2 text-sm">
              <span className="font-medium">{g.scope === 'COLLECTIVE' ? 'Tout le clan' : roleName(g.roleId)}</span>
              <span className="text-dim">{PERIOD[g.period]}</span>
              <span className="tabular-nums">{Number(g.targetAmount).toLocaleString('fr-FR')} pièces</span>
              {snap.canGoals && (
                <button type="button" className="btn ml-auto !py-0.5" disabled={busy} onClick={() => void stop(g.id)}>
                  Désactiver
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {snap.canGoals && (
        <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-4">
          <div>
            <label htmlFor="goal-scope" className="label">
              Pour
            </label>
            <select id="goal-scope" className="input" value={scope} onChange={(e) => setScope(e.target.value as 'ROLE' | 'COLLECTIVE')}>
              <option value="ROLE">Un rôle</option>
              <option value="COLLECTIVE">Tout le clan</option>
            </select>
          </div>
          {scope === 'ROLE' && (
            <div>
              <label htmlFor="goal-role" className="label">
                Rôle
              </label>
              <select id="goal-role" className="input" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="">Choisir…</option>
                {snap.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="goal-period" className="label">
              Période
            </label>
            <select
              id="goal-period"
              className="input"
              value={period}
              onChange={(e) => setPeriod(e.target.value as 'WEEK' | 'MONTH' | 'SESSION')}
            >
              {(Object.keys(PERIOD) as (keyof typeof PERIOD)[]).map((p) => (
                <option key={p} value={p}>
                  {PERIOD[p]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="goal-amount" className="label">
              Montant (pièces)
            </label>
            <input
              id="goal-amount"
              className="input"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 16))}
            />
          </div>
          <div className="sm:col-span-4 flex justify-end">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !amount || (scope === 'ROLE' && !roleId)}
              onClick={() => void add()}
            >
              Enregistrer l’objectif
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function History({ snap, csrfToken }: { snap: Snapshot; csrfToken: string }) {
  const [runs, setRuns] = useState<RunPage | null>(null);
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const load = useCallback(async () => {
    const r = await api<RunPage>(
      `/api/admin/automation/runs?page=${page}${key ? `&key=${key}` : ''}${status ? `&status=${status}` : ''}`,
      csrfToken,
    );
    if (r.ok) setRuns(r.data);
  }, [csrfToken, key, page, status]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const pages = runs ? Math.max(1, Math.ceil(runs.total / runs.pageSize)) : 1;
  return (
    <section className="card space-y-4 p-6" aria-labelledby="historique-titre">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="historique-titre" className="text-lg font-display font-medium">
          Historique des exécutions
        </h2>
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <select
            aria-label="Filtrer par automatisation"
            className="input !w-auto max-w-full"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes les automatisations</option>
            {snap.cards.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrer par état"
            className="input !w-auto max-w-full"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous les états</option>
            {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((s) => (
              <option key={s} value={s}>
                {STATUS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!runs ? (
        <Loading />
      ) : runs.items.length === 0 ? (
        <p className="text-sm text-dim">Aucune exécution pour ce filtre.</p>
      ) : (
        <ul className="space-y-1.5">
          {runs.items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line px-3 py-2 text-sm">
              <span className="font-medium">{r.label}</span>
              {r.kind === 'TEST' && <span className="text-dim">Test</span>}
              <span className={r.status === 'FAILED' ? 'text-signal' : r.status === 'SENT' ? 'text-fg' : 'text-dim'}>
                {STATUS[r.status]}
              </span>
              {r.error && <span className="text-signal">{r.error.label}</span>}
              <span className="ml-auto text-xs text-dim">{formatDate(r.sentAt ?? r.scheduledFor)}</span>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button className="btn !py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          <span>
            Page {page} / {pages}
          </span>
          <button className="btn !py-1" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Suivant
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * Centre d'automatisation : tout est désactivé par défaut. Salons et rôles se choisissent par leur NOM ; chaque message se prévisualise
 * (valeurs fictives) et s'essaie par un envoi de test. Aucune automatisation n'effectue de Wipe, de retrait, de sanction ni de changement de rôle.
 */
export function AutomationCenter({ csrfToken }: { csrfToken: string }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = useCallback(async () => {
    const r = await api<Snapshot>('/api/admin/automation', csrfToken);
    if (r.ok) {
      setError(null);
      setSnap(r.data);
      setVersion((v) => v + 1);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!snap) return <Loading />;
  const groups = [...new Map(snap.cards.map((c) => [c.group, c.groupLabel])).entries()];
  return (
    <div className="space-y-6">
      {(snap.failures > 0 || snap.incidents.open > 0) && (
        <div role="alert" className="rounded-lg border border-signal px-4 py-3 text-sm">
          {snap.failures > 0 && (
            <p>
              {snap.failures} exécution(s) d’automatisation en échec ces dernières 24 heures : ouvrez la carte concernée pour la relancer.
            </p>
          )}
          {snap.incidents.open > 0 && <p>{snap.incidents.open} incident(s) technique(s) en cours (voir plus bas).</p>}
        </div>
      )}
      {groups.map(([group, label]) => (
        <section key={group} className="card space-y-3 p-6" aria-labelledby={`g-${group}`}>
          <h2 id={`g-${group}`} className="text-lg font-display font-medium">
            {label}
          </h2>
          {snap.cards
            .filter((c) => c.group === group)
            .map((c) => (
              <AutomationCard key={`${c.key}-${version}`} card={c} snap={snap} csrfToken={csrfToken} onChanged={() => void load()} />
            ))}
        </section>
      ))}
      <Goals snap={snap} csrfToken={csrfToken} onChanged={() => void load()} />
      <section className="card space-y-3 p-6" aria-labelledby="incidents-titre">
        <h2 id="incidents-titre" className="text-lg font-display font-medium">
          Incidents techniques
        </h2>
        <p className="text-sm text-dim">
          Un bot arrêté ne peut pas s’alerter lui-même : son interruption est constatée à son redémarrage. L’historique est tenu même si
          l’alerte Discord est désactivée.
        </p>
        {snap.incidents.items.length === 0 ? (
          <p className="text-sm text-dim">Aucun incident enregistré.</p>
        ) : (
          <ul className="space-y-1.5">
            {snap.incidents.items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line px-3 py-2 text-sm">
                <span className="font-medium">{i.label}</span>
                <span className={i.status === 'OPEN' ? 'text-signal' : 'text-dim'}>{i.status === 'OPEN' ? 'En cours' : 'Rétabli'}</span>
                {i.detail && <span className="text-dim">{i.detail}</span>}
                <span className="ml-auto text-xs text-dim">{formatDate(i.openedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <History snap={snap} csrfToken={csrfToken} />
    </div>
  );
}
