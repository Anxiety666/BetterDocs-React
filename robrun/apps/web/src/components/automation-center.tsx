'use client';

import { DiscordLinkStatus, type DiscordLinkState } from './ui/discord-link-status';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { Icon, type IconName } from './icons';
import { DiscordText } from './discord-text';
import { readinessOf } from '@/lib/automation-readiness';
import { ModelPicker, type ModelItem, type ModelStyle } from './automation-models';
import { AutomationWizard } from './automation-wizard';
import { SettingHelp } from './ui/setting';
import { ErrorBox, Loading } from './ui/states';
import { GameIcon } from './ui/game-icon';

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
  kind: 'SCHEDULED' | 'TEST' | 'MANUAL';
  status: 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED';
  scheduledFor: string;
  sentAt: string | null;
  attempts: number;
  error: { code: string; label: string } | null;
  detail: string | null;
}
interface Card {
  key: string;
  group: string;
  groupLabel: string;
  label: string;
  description: string;
  schedule: 'daily' | 'weekly' | 'monthly' | 'interval';
  params: ParamSpec[];
  profiles: { id: string; label: string; hint: string; params: Record<string, ParamValue> }[];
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
  title: string | null;
  body: string | null;
  color: number | null;
  mentionRoleIds: string[];
  delivery: 'full' | 'anonymous';
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
  customized: boolean;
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
  canAdvanced: boolean;
  isOwner: boolean;
  assessments: Record<string, Record<string, Assessment>>;
  waivers: WaiverItem[];
  variables: Record<string, string>;
  deliveryLabels: Record<'full' | 'anonymous', string>;
  available: boolean;
  discord: DiscordLinkState;
  cards: Card[];
  channels: { id: string; name: string; botCanPost: boolean }[];
  suitable: Record<string, string[]>;
  roles: { id: string; name: string }[];
  goals: Goal[];
  incidents: { open: number; items: Incident[] };
  failures: number;
  canReminders: boolean;
  stats: { sent7d: number; ok7d: number; bot: 'connected' | 'disconnected' | 'unknown' };
}
interface RunPage {
  items: RunItem[];
  total: number;
  page: number;
  pageSize: number;
}
interface Assessment {
  blocked: string | null;
  warnings: { code: string; message: string; leaks: string[] }[];
  needsWaiver: boolean;
}
interface WaiverItem {
  id: string;
  automationKey: string;
  channelId: string;
  current: boolean;
  grantedAt: string | null;
  grantedByMe: boolean;
}
interface Preview {
  title: string;
  description: string;
  fields: { name: string; value: string }[];
  color: number;
  delivery: 'full' | 'anonymous';
  recipients: { channelName: string | null; concernedRoles: string[]; mentionedRoles: string[] };
  assessment: Assessment | null;
  sendAllowed: boolean | null;
  fingerprint: string;
}

const FILTERS_KEY = 'robrun.auto.filters.v1';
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

const toHex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const fromHex = (h: string) => parseInt(h.slice(1), 16);
const DEFAULT_COLOR = 0xc0392b;

interface Simulation {
  verdict: 'ready' | 'blocked' | 'disabled';
  checks: { code: string; ok: boolean; label: string }[];
  channelUsage: { sentLastHour: number; limit: number };
  occurrences: { at: string; runKey: string; outcome: 'planned' | 'filtered' | 'already'; existingStatus: string | null }[];
}
const VERDICT_TEXT: Record<Simulation['verdict'], string> = {
  ready: 'Prête : la prochaine occurrence serait envoyée.',
  blocked: 'Bloquée : corrigez le point en défaut ci-dessous.',
  disabled: 'Désactivée : rien ne serait envoyé tant qu’elle n’est pas activée.',
};
const OUTCOME_TEXT: Record<Simulation['occurrences'][number]['outcome'], string> = {
  planned: 'serait envoyée',
  filtered: 'écartée (jours ou plage horaire)',
  already: 'déjà traitée : aucun doublon',
};
function SimulationPanel({ sim }: { sim: Simulation }) {
  const fmt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });
  return (
    <div className="space-y-2 rounded-md border border-line bg-raised p-3 text-sm" aria-label="Simulation">
      <p className="font-medium">{VERDICT_TEXT[sim.verdict]}</p>
      <ul className="space-y-1">
        {sim.checks.map((c) => (
          <li key={c.code} className={c.ok ? 'text-dim' : 'text-danger'}>
            {c.ok ? 'OK' : 'À corriger'} · {c.label}
          </li>
        ))}
      </ul>
      <ol className="space-y-1 text-dim">
        {sim.occurrences.map((o) => (
          <li key={o.runKey}>
            {fmt(o.at)} · {OUTCOME_TEXT[o.outcome]}
          </li>
        ))}
      </ol>
      <p className="text-xs text-dim">Simulation en lecture seule : aucun message n’est envoyé et rien n’est enregistré.</p>
    </div>
  );
}

/** Dernier résultat de « Exécuter maintenant » par automatisation : conservé quand la liste se recharge après l'exécution. */
const lastRunResults = new Map<string, { ok: boolean; text: string }>();

const SCHEDULE_LABEL = {
  daily: 'Chaque jour',
  weekly: 'Chaque semaine',
  monthly: 'Chaque mois',
  interval: 'À intervalle régulier',
} as const;

/** Valeur d'un réglage telle que l'on veut la lire (pas la valeur technique). */
function paramText(spec: ParamSpec, v: ParamValue | undefined): string {
  if (v === undefined || v === '') return 'non défini';
  if (spec.type === 'bool') return v === true || v === 'true' ? 'oui' : 'non';
  if (spec.type === 'weekday') return WEEKDAYS[Number(v)] ?? String(v);
  if (spec.type === 'select') return spec.options?.find((o) => o.value === String(v))?.label ?? String(v);
  return String(v);
}

/** Résumé « vue essentielle » d'une carte : fréquence, rôle notifié, message, réglages indispensables. */
function essentials(card: Card, roles: { id: string; name: string }[]) {
  const name = (id: string) => roles.find((r) => r.id === id)?.name ?? 'Rôle supprimé';
  const time = card.params.find((p) => p.type === 'time');
  const day = card.params.find((p) => p.type === 'weekday');
  const parts: string[] = [SCHEDULE_LABEL[card.schedule]];
  if (day) parts[0] = `Chaque ${paramText(day, card.values[day.name]).toLowerCase()}`;
  if (time) parts.push(`à ${paramText(time, card.values[time.name])}`);
  else if (card.windowStart && card.windowEnd) parts.push(`entre ${card.windowStart} et ${card.windowEnd}`);
  const notified = card.mentionRoleIds.length > 0 ? card.mentionRoleIds : card.mentionRole ? card.roleIds : [];
  return {
    frequency: parts.join(' '),
    role: notified.length > 0 ? notified.map(name).join(', ') : card.mentionRole ? 'Aucun (au choix)' : 'Personne n’est mentionné',
    message: card.title ?? 'Message préconfiguré (modifiable dans « Configurer » → Avancé)',
    key: card.params
      .filter((p) => p.type !== 'time' && p.type !== 'weekday')
      .map((p) => `${p.label} : ${paramText(p, card.values[p.name])}`),
  };
}

function AutomationCard({
  card,
  snap,
  csrfToken,
  onChanged,
  model,
  modelStyles,
}: {
  card: Card;
  snap: Snapshot;
  csrfToken: string;
  onChanged: () => void;
  model?: ModelItem;
  modelStyles: ModelStyle[];
}) {
  const fb = useFeedback();
  const [enabled, setEnabled] = useState(card.enabled);
  const [channelId, setChannelId] = useState(card.channelId ?? '');
  const [roleIds, setRoleIds] = useState<string[]>(card.roleIds);
  const [values, setValues] = useState<Record<string, ParamValue>>(card.values);
  const [advanced, setAdvanced] = useState(card.customized);
  const [title, setTitle] = useState(card.title ?? '');
  const [body, setBody] = useState(card.body ?? '');
  const [color, setColor] = useState<string | null>(card.color === null ? null : toHex(card.color));
  const [mentionRoleIds, setMentionRoleIds] = useState<string[]>(card.mentionRoleIds);
  const [delivery, setDelivery] = useState<'full' | 'anonymous'>(card.delivery);
  const [days, setDays] = useState<number[]>(card.days);
  const [windowStart, setWindowStart] = useState(card.windowStart ?? '');
  const [windowEnd, setWindowEnd] = useState(card.windowEnd ?? '');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(card.lastError !== null);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  // « Exécuter maintenant » : confirmation en deux temps (jamais un envoi réel par accident) et résultat affiché sur la carte.
  const [confirmRun, setConfirmRun] = useState(false);
  const [runResult, setRunResultState] = useState<{ ok: boolean; text: string } | null>(lastRunResults.get(card.key) ?? null);
  const setRunResult = (value: { ok: boolean; text: string } | null) => {
    if (value) lastRunResults.set(card.key, value);
    else lastRunResults.delete(card.key);
    setRunResultState(value);
  };
  const runningRef = useRef(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  // Simulateur (13.7) : lecture seule, aucune écriture ni envoi.
  const [sim, setSim] = useState<Simulation | null>(null);
  // Confirmation UNIQUE de l'envoi complet vers un salon non réservé, demandée à l'enregistrement.
  const [pendingConfirm, setConfirmFull] = useState<{ preview: Preview; sig: string } | null>(null);
  const can = snap.canManage;
  const canAdv = snap.canAdvanced && can;
  const assess = channelId ? snap.assessments[card.key]?.[channelId] : undefined;
  const advancedFields = {
    title: title.trim() === '' ? null : title,
    body: body.trim() === '' ? null : body,
    color: color === null ? null : fromHex(color),
    mentionRoleIds,
    delivery,
    days: [...days].sort(),
    windowStart: windowStart === '' || windowEnd === '' ? null : windowStart,
    windowEnd: windowStart === '' || windowEnd === '' ? null : windowEnd,
  };
  const savedAdvanced = JSON.stringify({
    title: card.title,
    body: card.body,
    color: card.color,
    mentionRoleIds: card.mentionRoleIds,
    delivery: card.delivery,
    days: card.days,
    windowStart: card.windowStart,
    windowEnd: card.windowEnd,
  });
  const advancedDirty = JSON.stringify(advancedFields) !== savedAdvanced;
  const sig = JSON.stringify({ channelId, roleIds, advancedFields });
  // La confirmation ne vaut que pour les réglages affichés au moment où elle a été demandée.
  const confirmFull = pendingConfirm?.sig === `${sig}|${enabled}` ? pendingConfirm.preview : null;
  const waiver = snap.waivers.find((w) => w.automationKey === card.key && w.channelId === card.channelId) ?? null;
  const covered =
    waiver?.current === true &&
    channelId === (card.channelId ?? '') &&
    roleIds.join() === card.roleIds.join() &&
    JSON.stringify({ ...advancedFields, days: 0, windowStart: 0, windowEnd: 0 }) ===
      JSON.stringify({ ...JSON.parse(savedAdvanced), days: 0, windowStart: 0, windowEnd: 0 });
  const needsConfirm = snap.isOwner && enabled && delivery === 'full' && assess?.needsWaiver === true && !covered;
  const dirty =
    enabled !== card.enabled ||
    channelId !== (card.channelId ?? '') ||
    roleIds.join() !== card.roleIds.join() ||
    JSON.stringify(values) !== JSON.stringify(card.values) ||
    advancedDirty;
  const needsRoles = card.roles === 'required';
  const half = (windowStart === '') !== (windowEnd === '');
  const candidate = () => ({
    channelId: channelId || null,
    ...(card.roles !== 'none' ? { roleIds } : {}),
    ...(canAdv ? advancedFields : {}),
  });

  async function save(authorizeFull = false) {
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}`, csrfToken, {
      method: 'PUT',
      json: {
        enabled,
        channelId: channelId || null,
        ...(card.roles !== 'none' ? { roleIds } : {}),
        params: values,
        ...(canAdv && advancedDirty ? advancedFields : {}),
        ...(authorizeFull ? { authorizeFull: true } : {}),
      },
    });
    setBusy(false);
    setConfirmFull(null);
    if (r.ok) {
      fb.success(
        authorizeFull
          ? 'Automatisation enregistrée, envoi complet autorisé dans ce salon et automatisation activée.'
          : enabled
            ? 'Automatisation enregistrée et activée.'
            : 'Automatisation enregistrée (désactivée).',
      );
      onChanged();
    } else fb.error(r.message);
  }
  /** Enregistrer : si le message complet ira dans un salon non réservé, une confirmation unique (avertissement + aperçu) précède. */
  async function saveOrConfirm() {
    if (!needsConfirm) return void save();
    setBusy(true);
    const r = await api<Preview>(`/api/admin/automation/${card.key}/preview`, csrfToken, { method: 'POST', json: candidate() });
    setBusy(false);
    if (r.ok) setConfirmFull({ preview: r.data, sig: `${sig}|${enabled}` });
    else fb.error(r.message);
  }
  async function revokeWaiver() {
    if (!waiver) return;
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}/waiver/${waiver.id}`, csrfToken, { method: 'POST', json: { action: 'revoke' } });
    setBusy(false);
    if (r.ok) {
      fb.success('Autorisation retirée : l’envoi complet est de nouveau refusé dans ce salon.');
      onChanged();
    } else fb.error(r.message);
  }
  async function reset() {
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}`, csrfToken, { method: 'PUT', json: { reset: true } });
    setBusy(false);
    setConfirmReset(false);
    if (r.ok) {
      fb.success('Valeurs par défaut restaurées (l’état et le salon sont conservés).');
      onChanged();
    } else fb.error(r.message);
  }
  async function showPreview() {
    const r = await api<Preview>(`/api/admin/automation/${card.key}/preview`, csrfToken, {
      method: 'POST',
      json: canAdv ? candidate() : { channelId: channelId || null, ...(card.roles !== 'none' ? { roleIds } : {}) },
    });
    if (r.ok) {
      setPreview(r.data);
    } else fb.error(r.message);
  }
  async function simulate() {
    setBusy(true);
    const r = await api<Simulation>(`/api/admin/automation/${card.key}/simulate`, csrfToken);
    setBusy(false);
    if (r.ok) setSim(r.data);
    else fb.error(r.message);
  }
  async function test() {
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}/test`, csrfToken, { method: 'POST', json: candidate() });
    setBusy(false);
    if (r.ok) fb.success('Message de test envoyé (valeurs fictives, aucune mention).');
    else fb.error(r.message);
  }
  /** Envoie le VRAI message (configuration enregistrée) tout de suite, même programmation désactivée. Un seul envoi à la fois. */
  async function runNow() {
    if (runningRef.current) return;
    runningRef.current = true;
    setConfirmRun(false);
    setRunResult(null);
    setBusy(true);
    const r = await api<{ outcome: 'sent' | 'nothing'; message?: string }>(`/api/admin/automation/${card.key}/run`, csrfToken, {
      method: 'POST',
      json: {},
    });
    setBusy(false);
    runningRef.current = false;
    if (r.ok) {
      setRunResult({
        ok: true,
        text:
          r.data.outcome === 'sent'
            ? 'Message envoyé avec les données réelles.'
            : (r.data.message ?? 'Rien à signaler : aucun message envoyé.'),
      });
    } else setRunResult({ ok: false, text: r.message });
    onChanged();
  }
  async function retry() {
    setBusy(true);
    const r = await api<{ retried: number }>(`/api/admin/automation/${card.key}/retry`, csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (r.ok) fb.success(r.data.retried > 0 ? `${r.data.retried} exécution(s) relancée(s).` : 'Rien à relancer.');
    else fb.error(r.message);
    onChanged();
  }

  const channelName = snap.channels.find((c) => c.id === card.channelId)?.name ?? null;
  const channelInfo = snap.channels.find((c) => c.id === card.channelId);
  const ready = readinessOf({
    enabled: card.enabled,
    channelId: card.channelId,
    channelUsable: card.channelId ? (channelInfo ? channelInfo.botCanPost : false) : null,
    rolesRequired: card.roles === 'required',
    roleCount: card.roleIds.length,
    lastError: card.lastError,
    hasRun: card.lastRun !== null,
    customized: card.customized,
  });
  const TONES = {
    ok: { cls: 'text-ok', dot: 'bg-ok' },
    warn: { cls: 'text-gold', dot: 'bg-gold' },
    bad: { cls: 'text-signal', dot: 'bg-signal' },
    dim: { cls: 'text-dim', dot: 'bg-line-strong' },
  } as const;
  const state = { label: ready.label, ...TONES[ready.tone] };
  const switchBlocked = !can || busy || (!channelId && !enabled) || (needsRoles && roleIds.length === 0 && !enabled);
  async function quickToggle(next: boolean) {
    setEnabled(next);
    if (dirty) {
      setOpen(true);
      return fb.info('Des modifications ne sont pas enregistrées : enregistrez la configuration pour appliquer ce changement.');
    }
    setBusy(true);
    const r = await api(`/api/admin/automation/${card.key}`, csrfToken, { method: 'PUT', json: { enabled: next } });
    setBusy(false);
    if (r.ok) {
      fb.success(next ? 'Automatisation activée.' : 'Automatisation désactivée.');
      onChanged();
    } else {
      setEnabled(!next);
      fb.error(r.message);
    }
  }
  const ess = essentials(card, snap.roles);
  const act = 'btn btn-quiet !py-1.5 inline-flex items-center justify-center gap-2 text-sm';

  return (
    <article className="da-raised" aria-label={card.label}>
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className={`mt-2 size-2.5 shrink-0 rounded-full ${state.dot}`} />
          <div className="min-w-0 flex-1">
            <h3 className="font-medium">
              {card.label}
              {card.customized && <span className="ml-2 text-xs font-normal text-dim">Personnalisée</span>}
            </h3>
            <p className="mt-0.5 text-sm text-dim">{card.description}</p>
          </div>
          <Switch
            checked={enabled}
            label={`${enabled ? 'Désactiver' : 'Activer'} « ${card.label} »`}
            disabled={switchBlocked}
            title={!channelId && !enabled ? 'Choisissez d’abord un salon (bouton Configurer).' : undefined}
            onChange={(next) => void quickToggle(next)}
          />
        </div>
        {ready.hint && (
          <p className={`text-sm ${state.cls}`} role="note">
            {ready.hint}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
          <div className="da-cell">
            <dt className="text-xs text-muted">État</dt>
            <dd className={`font-medium ${state.cls}`}>{state.label}</dd>
          </div>
          <div className="da-cell">
            <dt className="text-xs text-muted">Salon</dt>
            <dd className="truncate">{channelName ? `#${channelName}` : <span className="text-gold">À choisir</span>}</dd>
          </div>
          <div className="da-cell">
            <dt className="text-xs text-muted">Fréquence</dt>
            <dd>{ess.frequency}</dd>
          </div>
          <div className="da-cell">
            <dt className="text-xs text-muted">Prochaine exécution</dt>
            <dd className="tabular-nums">
              {card.enabled && card.nextRunAt ? formatDate(card.nextRunAt) : <span className="text-dim">—</span>}
            </dd>
          </div>
        </dl>
        <details className="group/det text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted hover:text-fg lg:min-h-8 [&::-webkit-details-marker]:hidden">
            <Icon name="plus" className="size-3.5 transition-transform group-open/det:rotate-45" /> Tous les détails
          </summary>
          <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Salon Discord</dt>
              <dd>{channelName ? `#${channelName}` : <span className="text-dim">Aucun salon</span>}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Dernière exécution</dt>
              <dd>
                {card.lastRun ? (
                  <>
                    {STATUS[card.lastRun.status]} ·{' '}
                    <span className="tabular-nums text-dim">{formatDate(card.lastRun.sentAt ?? card.lastRun.scheduledFor)}</span>
                  </>
                ) : (
                  <span className="text-dim">Jamais</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Prochaine exécution</dt>
              <dd className="tabular-nums">
                {card.enabled && card.nextRunAt ? formatDate(card.nextRunAt) : <span className="text-dim">—</span>}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">État</dt>
              <dd className={state.cls}>{state.label}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Fréquence et horaire</dt>
              <dd>{ess.frequency}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Rôle notifié</dt>
              <dd>{ess.role}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Message</dt>
              <dd className="break-words">{ess.message}</dd>
            </div>
            {ess.key.length > 0 && (
              <div className="sm:col-span-2 lg:col-span-4">
                <dt className="text-xs text-muted">Réglages indispensables</dt>
                <dd className="text-dim">{ess.key.join(' · ')}</dd>
              </div>
            )}
          </dl>
        </details>
        {card.lastRun?.detail && <p className="break-words text-sm text-signal">{card.lastRun.detail}</p>}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label={`Actions de « ${card.label} »`}>
          {can && (
            <button
              type="button"
              className={`${act} !bg-crimson !text-white`}
              disabled={busy || !card.channelId || dirty || confirmRun}
              title={
                dirty
                  ? 'Enregistrez d’abord : l’exécution utilise la configuration enregistrée.'
                  : 'Envoie maintenant le vrai message, avec les données réelles, même si l’automatisation est désactivée.'
              }
              onClick={() => setConfirmRun(true)}
            >
              <GameIcon id="execution-manuelle" size={20} /> Exécuter maintenant
            </button>
          )}
          <button
            type="button"
            className={act}
            disabled={busy}
            title="Montre ce qui se passerait : prochaines occurrences, doublons évités, place dans le salon. Rien n’est envoyé."
            onClick={() => (sim ? setSim(null) : void simulate())}
          >
            <GameIcon id="apercu-test" size={20} /> {sim ? 'Masquer la simulation' : 'Simuler'}
          </button>
          <button type="button" className={act} title="Affiche le rendu du message ; rien n’est envoyé." onClick={() => void showPreview()}>
            <Icon name="eye" className="size-4" /> Prévisualiser
          </button>
          {can && (
            <button
              type="button"
              className={act}
              disabled={busy || !channelId}
              title="Envoie un message d’exemple avec des données fictives."
              onClick={() => void test()}
            >
              <Icon name="flask" className="size-4" /> Envoyer un test
            </button>
          )}
          <button
            type="button"
            className={act}
            aria-expanded={open}
            title="Salon, rôles, horaires, seuils et réglages avancés."
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name="cog" className="size-4" /> Configurer
          </button>
          <button type="button" className={act} aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
            <GameIcon id="historique-execution" size={20} /> Historique
          </button>
          {can && card.lastError && (
            <button
              type="button"
              className={act}
              disabled={busy}
              title="Relance les envois en échec des dernières 24 h."
              onClick={() => void retry()}
            >
              <Icon name="refresh" className="size-4" /> Relancer les échecs
            </button>
          )}
          {card.key === 'members_never_logged' && snap.canReminders && (
            <a className={act} href="/admin/rappels" title="Envoyer un rappel privé aux membres concernés.">
              <Icon name="megaphone" className="size-4" /> Rappels privés
            </a>
          )}
        </div>
        {sim && <SimulationPanel sim={sim} />}
        {preview && (
          <div className="space-y-2 rounded-md border border-line bg-raised p-3 text-sm" aria-label="Aperçu du message">
            <div className="space-y-1 border-l-4 pl-3" style={{ borderColor: toHex(preview.color) }}>
              <p className="font-medium">{preview.title}</p>
              {preview.description && <DiscordText text={preview.description} className="text-dim" />}
              {preview.fields.map((f) => (
                <p key={f.name}>
                  <span className="text-dim">{f.name} : </span>
                  {f.value}
                </p>
              ))}
            </div>
            <p className="text-xs text-dim">
              Destinataires : {preview.recipients.channelName ? `#${preview.recipients.channelName}` : 'aucun salon choisi'}
              {preview.recipients.concernedRoles.length > 0 && ` · rôles concernés : ${preview.recipients.concernedRoles.join(', ')}`}
              {preview.recipients.mentionedRoles.length > 0 &&
                ` · rôles mentionnés à l’envoi : ${preview.recipients.mentionedRoles.join(', ')}`}{' '}
              · mode {preview.delivery === 'anonymous' ? 'anonymisé' : 'complet'} · empreinte {preview.fingerprint}
            </p>
            {preview.assessment && preview.assessment.warnings.length > 0 && (
              <p className="text-xs text-gold">
                {preview.sendAllowed
                  ? 'Envoi autorisé malgré les avertissements.'
                  : 'Envoi refusé en l’état (autorisation ou mode anonyme requis).'}
              </p>
            )}
            <p className="text-xs text-dim">Valeurs d’exemple fictives ; aucune mention réelle dans l’aperçu.</p>
          </div>
        )}
        {confirmRun && (
          <div className="space-y-2 rounded-md border border-line bg-raised p-3 text-sm" role="alert">
            <p>
              Envoyer maintenant le message réel dans le salon enregistré ? Il ne change ni l’état ni la prochaine exécution programmée. Une
              deuxième exécution manuelle ne sera possible qu’après quelques secondes.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary !py-1" disabled={busy} onClick={() => void runNow()}>
                Oui, exécuter maintenant
              </button>
              <button type="button" className="btn !py-1" disabled={busy} onClick={() => setConfirmRun(false)}>
                Annuler
              </button>
            </div>
          </div>
        )}
        {runResult && (
          <p
            className={runResult.ok ? 'text-sm text-fg' : 'text-sm text-signal'}
            role={runResult.ok ? 'status' : 'alert'}
            data-testid="run-result"
          >
            {runResult.text}
          </p>
        )}
        {showHistory && <RunHistory csrfToken={csrfToken} automationKey={card.key} />}
      </div>
      {open && (
        <div className="space-y-4 border-t border-line px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 max-w-full text-sm text-dim">{card.description}</p>
            {canAdv && (
              <div className="flex gap-1 text-sm" role="group" aria-label="Mode de réglage">
                <button
                  type="button"
                  className={advanced ? 'btn !py-1' : 'btn btn-primary !py-1'}
                  aria-pressed={!advanced}
                  onClick={() => setAdvanced(false)}
                >
                  Simple
                </button>
                <button
                  type="button"
                  className={advanced ? 'btn btn-primary !py-1' : 'btn !py-1'}
                  aria-pressed={advanced}
                  onClick={() => setAdvanced(true)}
                >
                  Avancé
                </button>
              </div>
            )}
          </div>
          {canAdv && model && (
            <ModelPicker
              item={model}
              styles={modelStyles}
              customised={card.customized || advancedDirty}
              disabled={busy}
              onLoad={(v) => {
                setTitle(v.title);
                setBody(v.body);
                setColor(toHex(v.color));
                setDays(v.days);
                setWindowStart(v.windowStart ?? '');
                setWindowEnd(v.windowEnd ?? '');
                setDelivery('full');
                setValues((prev) => ({ ...prev, ...v.params }));
                setAdvanced(true);
              }}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`ch-${card.key}`} className="label">
                Où publier le message
              </label>
              <SettingHelp
                info={{
                  what: 'Le salon Discord où le bot enverra ce message.',
                  why: 'Choisir l’endroit où le clan le verra, sans que vous ayez à poster vous-même.',
                  effect:
                    'Changer de salon déplace les prochains envois ; les anciens messages restent où ils sont. Rien ne part tant que l’automatisation est désactivée.',
                  requires: 'Le bot doit pouvoir écrire dans ce salon (sinon un avertissement s’affiche).',
                }}
              />
              <select
                id={`ch-${card.key}`}
                className="input"
                disabled={!can || busy}
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
              >
                <option value="">Aucun salon</option>
                {snap.channels.map((c) => {
                  const a = snap.assessments[card.key]?.[c.id];
                  const blocked = !c.botCanPost || (a?.blocked ?? null) !== null;
                  return (
                    <option key={c.id} value={c.id} disabled={blocked && c.id !== channelId}>
                      #{c.name}
                      {blocked ? ' — droits du bot manquants' : a ? ' — attention : non réservé' : ''}
                    </option>
                  );
                })}
              </select>
              <p className="hint">
                {card.publicData
                  ? 'Informations publiques du jeu uniquement (aucune donnée du clan) : tout salon où le bot peut publier, y compris public ou d’annonces. Rien n’est republié automatiquement vers d’autres serveurs.'
                  : card.privateToRoles
                    ? 'Salon idéal : visible des seuls rôles rappelés.'
                    : 'Salon idéal : visible des seuls rôles autorisés à consulter ces informations. Le bot revérifie le salon à chaque envoi.'}
              </p>
              {!snap.available && (
                <p className="hint !text-gold">
                  Liste des salons indisponible : la raison exacte et le bouton « Réessayer » sont affichés en haut de la page.
                </p>
              )}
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
                          setRoleIds(
                            e.target.checked ? (card.mentionRole ? [r.id] : [...roleIds, r.id]) : roleIds.filter((x) => x !== r.id),
                          )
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
          {canAdv && (
            <div>
              <label htmlFor={`dl-${card.key}`} className="label">
                Quelles informations afficher
              </label>
              <SettingHelp
                info={{
                  what: 'Complet : les noms et montants apparaissent. Anonymisé : aucune donnée de membre.',
                  why: 'Protéger la vie privée si le salon est ouvert à beaucoup de monde.',
                  effect:
                    'Le mode complet dans un salon non réservé demande la confirmation d’un administrateur principal à l’enregistrement.',
                  recommended: 'anonymisé dans un salon ouvert à tous',
                }}
              />
              <select
                id={`dl-${card.key}`}
                className="input"
                disabled={busy}
                value={delivery}
                onChange={(e) => setDelivery(e.target.value === 'anonymous' ? 'anonymous' : 'full')}
              >
                {(Object.keys(snap.deliveryLabels) as ('full' | 'anonymous')[]).map((d) => (
                  <option key={d} value={d}>
                    {snap.deliveryLabels[d]}
                  </option>
                ))}
              </select>
              <p className="hint">Anonymisé : ni nom, ni montant, ni mention de membre ; permis dans n’importe quel salon.</p>
            </div>
          )}
          {assess && assess.warnings.length > 0 && (
            <div className="space-y-1 rounded-md border border-gold/40 p-3 text-sm" role="note" aria-label="Avertissements sur le salon">
              <p className="font-medium text-gold">Avertissements sur ce salon</p>
              <ul className="list-disc space-y-1 pl-5">
                {assess.warnings.map((w) => (
                  <li key={w.code}>
                    {w.message}
                    {w.leaks.length > 0 && <span className="text-dim"> Visible notamment par : {w.leaks.slice(0, 6).join(', ')}.</span>}
                  </li>
                ))}
              </ul>
              {assess.needsWaiver && (
                <p className="text-dim">
                  {snap.isOwner
                    ? 'Le message complet sera publié ici après votre confirmation à l’enregistrement. Le mode « anonymisé » ne contient aucune donnée.'
                    : 'Le message complet ne peut être publié ici que sur confirmation d’un administrateur principal. Le mode « anonymisé » ne contient aucune donnée.'}
                </p>
              )}
            </div>
          )}
          {waiver?.current === true && delivery === 'full' && channelId === card.channelId && (
            <p className="text-sm text-dim">
              Envoi complet autorisé dans ce salon{waiver.grantedAt ? ` depuis le ${formatDate(waiver.grantedAt)}` : ''}, sans échéance ;
              toute modification du salon ou du contenu demandera une nouvelle confirmation.{' '}
              {snap.isOwner && (
                <button type="button" className="underline" disabled={busy} onClick={() => void revokeWaiver()}>
                  Retirer l’autorisation
                </button>
              )}
            </p>
          )}
          {card.profiles.length > 0 && (
            <div className="space-y-2 rounded-md border border-line p-3" aria-label="Profils recommandés">
              <p className="text-sm font-medium">Profils recommandés</p>
              <p className="text-sm text-dim">
                Aucun seuil ne convient à tous les clans : choisissez un profil, il remplit les champs ci-dessous. Rien n’est enregistré
                avant « Enregistrer ».
              </p>
              <div className="flex flex-wrap gap-2">
                {card.profiles.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    className="btn !py-1"
                    disabled={!can || busy}
                    title={pr.hint}
                    onClick={() => setValues((prev) => ({ ...prev, ...pr.params }))}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
              <ul className="space-y-1 text-sm text-dim">
                {card.profiles.map((pr) => (
                  <li key={pr.id}>
                    <span className="text-ink">{pr.label}</span> : {pr.hint}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
          {advanced && canAdv && (
            <div className="space-y-4 rounded-md border border-line p-3" aria-label="Réglages avancés">
              <p className="text-sm font-medium">Réglages avancés</p>
              <p className="hint">
                Facultatif : titre, texte, couleur, jours et horaires. Les valeurs par défaut conviennent à la plupart des clans ; le bouton
                de restauration remet les défauts. Un aperçu ou un test n’envoie jamais de vraies données ni de mention.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={`ti-${card.key}`} className="label">
                    Titre du message
                  </label>
                  <input
                    id={`ti-${card.key}`}
                    className="input"
                    maxLength={100}
                    disabled={busy}
                    value={title}
                    placeholder="Titre d’origine"
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label htmlFor={`bo-${card.key}`} className="label">
                  Texte d’introduction
                </label>
                <textarea
                  id={`bo-${card.key}`}
                  className="input min-h-20"
                  maxLength={800}
                  disabled={busy}
                  value={body}
                  placeholder="Ajouté avant le contenu du message"
                  onChange={(e) => setBody(e.target.value)}
                />
                <p className="hint">
                  Variables sûres :{' '}
                  {Object.entries(snap.variables).map(([name, label], i) => (
                    <span key={name}>
                      {i > 0 && ', '}
                      <code className="font-mono">{`{${name}}`}</code> ({label})
                    </span>
                  ))}
                  . Aucune donnée de membre ni montant ; les mentions et les secrets sont refusés.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={color !== null}
                      onChange={(e) => setColor(e.target.checked ? toHex(DEFAULT_COLOR) : null)}
                    />
                    Couleur personnalisée
                  </label>
                  {color !== null && (
                    <input
                      type="color"
                      aria-label="Couleur de l’embed"
                      className="mt-2 h-9 w-20"
                      disabled={busy}
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                    />
                  )}
                </div>
                <fieldset>
                  <legend className="label">Jours d’envoi (tous si aucun coché)</legend>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {WEEKDAYS.slice(1).map((l, i) => (
                      <label key={l} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={days.includes(i + 1)}
                          onChange={(e) => setDays(e.target.checked ? [...days, i + 1] : days.filter((d) => d !== i + 1))}
                        />
                        {l.slice(0, 3)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <p className="label">Plage horaire (heure de Paris)</p>
                  <div className="flex items-center gap-2">
                    <input
                      className="input"
                      type="time"
                      aria-label="Début de plage"
                      disabled={busy}
                      value={windowStart}
                      onChange={(e) => setWindowStart(e.target.value)}
                    />
                    <span className="text-dim">à</span>
                    <input
                      className="input"
                      type="time"
                      aria-label="Fin de plage"
                      disabled={busy}
                      value={windowEnd}
                      onChange={(e) => setWindowEnd(e.target.value)}
                    />
                  </div>
                  <p className="hint">
                    {half ? 'Renseignez le début ET la fin (ou videz les deux). ' : ''}Hors de la plage, rien n’est envoyé ; une plage qui
                    passe minuit est permise.
                  </p>
                </div>
              </div>
              <fieldset>
                <legend className="label">Rôles à mentionner (5 au plus, jamais @everyone)</legend>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border border-line p-2">
                  {snap.roles.map((r) => (
                    <label key={r.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        disabled={busy || (!mentionRoleIds.includes(r.id) && mentionRoleIds.length >= 5)}
                        checked={mentionRoleIds.includes(r.id)}
                        onChange={(e) =>
                          setMentionRoleIds(e.target.checked ? [...mentionRoleIds, r.id] : mentionRoleIds.filter((x) => x !== r.id))
                        }
                      />
                      {r.name}
                    </label>
                  ))}
                </div>
                <p className="hint">Les tests et aperçus ne notifient jamais ces rôles.</p>
              </fieldset>
              <div className="text-sm text-dim">
                <p className="font-medium text-fg">Ce qui reste restreint</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Le salon doit exister et le bot doit pouvoir y voir, écrire et joindre des embeds : aucune autorisation n’y change rien.
                  </li>
                  <li>
                    Contenu complet sensible dans un salon non réservé : autorisation d’un administrateur principal, sans échéance,
                    révocable à tout moment, sans effet dès que le salon ou le contenu change.
                  </li>
                  <li>
                    Aucun secret ni mention brute dans les textes ; variables limitées à la liste ci-dessus ; jamais @everyone ni @here ;
                    anti-spam de 10 messages par salon et par heure.
                  </li>
                  <li>
                    Aucun montant ni donnée de membre dans les variables ; les protections RGPD et l’intégrité financière ne sont pas
                    modifiables ici.
                  </li>
                </ul>
              </div>
            </div>
          )}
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
          {confirmFull && (
            <div
              className="space-y-2 rounded-md border border-gold/40 p-3 text-sm"
              role="alertdialog"
              aria-label="Confirmer l’envoi complet"
            >
              <p className="font-medium text-gold">Message confidentiel dans un salon non réservé</p>
              <p>
                Ce message contient des informations du clan. Des membres sans droit sur ces informations pourront le lire dans{' '}
                {confirmFull.recipients.channelName ? `#${confirmFull.recipients.channelName}` : 'ce salon'}
                {confirmFull.assessment?.warnings.some((w) => w.leaks.length > 0)
                  ? ` (visible notamment par : ${confirmFull.assessment.warnings
                      .flatMap((w) => w.leaks)
                      .slice(0, 6)
                      .join(', ')})`
                  : ''}
                .
              </p>
              <div className="rounded-md border border-line bg-raised p-2">
                <p className="font-medium">{confirmFull.title}</p>
                <p className="text-xs text-dim">
                  {confirmFull.recipients.concernedRoles.length > 0 &&
                    `Rôles concernés : ${confirmFull.recipients.concernedRoles.join(', ')}. `}
                  {confirmFull.recipients.mentionedRoles.length > 0 && `Mentions : ${confirmFull.recipients.mentionedRoles.join(', ')}. `}
                  Exemple aux valeurs fictives.
                </p>
              </div>
              <p className="text-dim">
                Votre confirmation enregistre les réglages, autorise cet envoi complet (sans échéance, retirable à tout moment) et active
                l’automatisation en une seule opération.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary !py-1" disabled={busy} onClick={() => void save(true)}>
                  Confirmer et enregistrer
                </button>
                <button
                  type="button"
                  className="btn !py-1"
                  disabled={busy}
                  onClick={() => {
                    setDelivery('anonymous');
                    setConfirmFull(null);
                  }}
                >
                  Passer en mode anonymisé
                </button>
                <button type="button" className="btn !py-1" disabled={busy} onClick={() => setConfirmFull(null)}>
                  Annuler
                </button>
              </div>
            </div>
          )}
          {confirmReset && (
            <p className="text-sm text-gold" role="alert">
              Restaurer les valeurs par défaut efface textes, couleur, rôles, jours, plage et seuils de CETTE automatisation (l’état et le
              salon sont conservés). Confirmer ?
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            {canAdv && (
              <button
                type="button"
                className="btn !py-1 sm:mr-auto"
                disabled={busy}
                onClick={() => (confirmReset ? void reset() : setConfirmReset(true))}
              >
                {confirmReset ? 'Oui, restaurer' : 'Restaurer les valeurs par défaut'}
              </button>
            )}
            {can && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !dirty || half || confirmFull !== null}
                onClick={() => void saveOrConfirm()}
              >
                {busy ? 'Enregistrement…' : 'Enregistrer la configuration'}
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

function Switch({
  checked,
  label,
  disabled,
  title,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled: boolean;
  title?: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson disabled:cursor-not-allowed disabled:opacity-50"
    >
      {/* Zone tactile de 44 px de haut ; la piste visible garde 32 px. */}
      <span
        className={`relative inline-flex h-8 w-12 items-center rounded-full border transition-colors ${checked ? 'border-crimson bg-crimson-deep' : 'border-line-strong bg-panel-3'}`}
      >
        <span className={`inline-block size-5 rounded-full bg-fg transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
      </span>
    </button>
  );
}

/** Dernières exécutions d'UNE automatisation (lecture seule). */
function RunHistory({ csrfToken, automationKey }: { csrfToken: string; automationKey: string }) {
  const [runs, setRuns] = useState<RunPage | null>(null);
  useEffect(() => {
    let live = true;
    void api<RunPage>(`/api/admin/automation/runs?page=1&key=${automationKey}`, csrfToken).then((r) => {
      if (live && r.ok) setRuns(r.data);
    });
    return () => {
      live = false;
    };
  }, [csrfToken, automationKey]);
  if (!runs) return <Loading />;
  if (runs.items.length === 0) return <p className="text-sm text-dim">Aucune exécution enregistrée pour cette automatisation.</p>;
  return (
    <ul className="space-y-1.5" aria-label="Dernières exécutions">
      {runs.items.slice(0, 8).map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border border-line px-3 py-1.5 text-sm">
          <span className={r.status === 'FAILED' ? 'text-signal' : r.status === 'SENT' ? 'text-ok' : 'text-dim'}>{STATUS[r.status]}</span>
          <span className="text-dim">{r.kind === 'MANUAL' ? 'Manuelle' : r.kind === 'TEST' ? 'Test' : 'Planifiée'}</span>
          {r.error && <span className="text-signal">{r.error.label}</span>}
          <span className="ml-auto text-xs tabular-nums text-dim">{formatDate(r.sentAt ?? r.scheduledFor)}</span>
        </li>
      ))}
    </ul>
  );
}

const CATEGORIES: { id: string; label: string; icon: IconName }[] = [
  { id: 'finance', label: 'Finances', icon: 'coin' },
  { id: 'members', label: 'Membres', icon: 'members' },
  { id: 'events', label: 'Opérations', icon: 'calendar' },
  { id: 'game', label: 'Serveurs ROB RUN', icon: 'globe' },
  { id: 'communication', label: 'Communication', icon: 'megaphone' },
  { id: 'tech', label: 'Surveillance technique', icon: 'cog' },
];
/** Rapports de synthèse et actualités : présentés dans « Communication » (présentation seulement, la logique ne change pas). */
const COMMUNICATION = new Set(['staff_report', 'game_news', 'game_summary', 'game_daily_tip']);
const categoryOf = (c: Card): string => (COMMUNICATION.has(c.key) ? 'communication' : c.group);
/** Minuscules sans accents : « technique » et « Opérations » se trouvent quelle que soit la saisie. */
const foldText = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Texte interrogé par la recherche : nom, description ET catégorie affichée (sinon « technique » ne trouve rien). */
const searchText = (c: Card): string =>
  foldText(`${c.label} ${c.description} ${CATEGORIES.find((x) => x.id === categoryOf(c))?.label ?? ''} ${c.key.replace(/_/g, ' ')}`);

function Tile({ label, value, tone, hint }: { label: string; value: number | string; tone?: 'ok' | 'bad'; hint?: string }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="whitespace-nowrap text-xs text-dim">{label}</p>
      <p
        className={`mt-1 break-words text-xl sm:text-2xl font-medium tabular-nums ${tone === 'bad' ? 'text-signal' : tone === 'ok' ? 'text-ok' : ''}`}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 hidden truncate text-xs text-muted sm:block">{hint}</p>}
    </div>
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
              {r.kind === 'MANUAL' && <span className="text-dim">Manuelle</span>}
              <span className={r.status === 'FAILED' ? 'text-signal' : r.status === 'SENT' ? 'text-fg' : 'text-dim'}>
                {STATUS[r.status]}
              </span>
              {r.error && <span className="text-signal">{r.error.label}</span>}
              <span className="ml-auto text-xs text-dim">{formatDate(r.sentAt ?? r.scheduledFor)}</span>
              {r.detail && <span className="basis-full break-words text-xs text-dim">{r.detail}</span>}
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
interface Diagnostic {
  guildId: string;
  webVersion: string;
  botVersion: string | null;
  botSeenAt: string | null;
  steps: { id: string; label: string; ok: boolean; detail: string }[];
  automations: {
    key: string;
    label: string;
    enabled: boolean;
    channelId: string | null;
    channelName: string | null;
    status: 'ok' | 'warning' | 'error' | 'idle';
    detail: string;
  }[];
}

/** Diagnostic Discord en lecture seule : dit précisément ce qui répond (ou refuse) côté Discord, serveur, salons et chaque automatisation. */
function DiagnosticPanel({ csrfToken }: { csrfToken: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Diagnostic | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setBusy(true);
    setError(null);
    const r = await api<Diagnostic>('/api/admin/automation/diagnostic', csrfToken);
    setBusy(false);
    if (r.ok) setResult(r.data);
    else setError(r.message);
  }
  const mark = { ok: 'OK', warning: 'À surveiller', error: 'Refus', idle: 'Sans salon' } as const;
  return (
    <details className="card p-6">
      <summary className="flex py-3 cursor-pointer items-center text-lg font-display font-medium">Diagnostic Discord</summary>
      <div className="mt-3 space-y-3 text-sm">
        <p className="text-dim">
          Vérifie, sans rien envoyer, le jeton du bot, le serveur, les rôles, les salons et, pour chaque automatisation, si un envoi serait
          accepté — et sinon pourquoi (appel, statut HTTP, code Discord).
        </p>
        <button type="button" className="btn btn-primary !py-1" disabled={busy} onClick={() => void run()}>
          {busy ? 'Vérification…' : 'Lancer le diagnostic'}
        </button>
        {error && (
          <p role="alert" className="break-words text-signal">
            {error}
          </p>
        )}
        {result && (
          <div className="space-y-3">
            <p className="break-words text-xs text-dim">
              Serveur configuré : {result.guildId} · site v{result.webVersion} · bot{' '}
              {result.botVersion ? `v${result.botVersion}` : 'jamais vu'}
              {result.botSeenAt ? ` (dernier signal : ${formatDate(result.botSeenAt)})` : ''}
            </p>
            <ul className="space-y-1">
              {result.steps.map((st) => (
                <li key={st.id} className="break-words">
                  <span className={st.ok ? 'text-fg' : 'text-signal'}>{st.ok ? 'OK' : 'Échec'}</span> — {st.label} :{' '}
                  <span className="text-dim">{st.detail}</span>
                </li>
              ))}
            </ul>
            <ul className="space-y-1">
              {result.automations
                .filter((a) => a.status !== 'idle')
                .map((a) => (
                  <li key={a.key} className="break-words rounded-md border border-line px-3 py-2">
                    <span className="font-medium">{a.label}</span> —{' '}
                    <span className={a.status === 'error' ? 'text-signal' : a.status === 'warning' ? 'text-gold' : 'text-fg'}>
                      {mark[a.status]}
                    </span>
                    {a.channelName ? ` · #${a.channelName}` : ''}
                    <span className="block text-xs text-dim">{a.detail}</span>
                  </li>
                ))}
            </ul>
            {result.automations.every((a) => a.status === 'idle') && <p className="text-dim">Aucune automatisation n’a encore de salon.</p>}
          </div>
        )}
      </div>
    </details>
  );
}

export function AutomationCenter({ csrfToken }: { csrfToken: string }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'error'>('all');
  const [wizard, setWizard] = useState(false);
  // Filtres mémorisés dans ce navigateur (jamais envoyés au serveur) : on retrouve sa vue en revenant sur la page.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FILTERS_KEY);
      const f = raw ? (JSON.parse(raw) as { category?: unknown; status?: unknown }) : null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (typeof f?.category === 'string' && /^[a-z_]{1,32}$/.test(f.category)) setCategory(f.category);
      if (f?.status === 'active' || f?.status === 'inactive' || f?.status === 'error') setStatusFilter(f.status);
    } catch {
      /* stockage indisponible : pas de mémoire des filtres */
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      window.localStorage.setItem(FILTERS_KEY, JSON.stringify({ category, status: statusFilter }));
    } catch {
      /* ignoré */
    }
  }, [restored, category, statusFilter]);
  const [models, setModels] = useState<{ items: ModelItem[]; styles: ModelStyle[] } | null>(null);
  const [reading, setReading] = useState(false);
  const [lastOk, setLastOk] = useState<string | null>(null);
  const load = useCallback(async () => {
    setReading(true);
    const r = await api<Snapshot>('/api/admin/automation', csrfToken);
    setReading(false);
    if (r.ok) {
      setError(null);
      if (r.data.discord.ok) setLastOk(r.data.discord.syncedAt);
      setSnap(r.data);
      setVersion((v) => v + 1);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const canAdvanced = snap?.canAdvanced ?? false;
  useEffect(() => {
    if (!canAdvanced) return;
    void api<{ items: ModelItem[]; styles: ModelStyle[] }>('/api/admin/automation/presets', csrfToken).then((r) => {
      if (r.ok) setModels(r.data);
    });
  }, [canAdvanced, csrfToken]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!snap) return <Loading />;
  const needles = foldText(query).split(/\s+/).filter(Boolean);
  const visible = snap.cards.filter((c) => {
    if (category !== 'all' && categoryOf(c) !== category) return false;
    if (statusFilter === 'active' && !c.enabled) return false;
    if (statusFilter === 'inactive' && c.enabled) return false;
    if (statusFilter === 'error' && !c.lastError) return false;
    if (needles.length === 0) return true;
    const hay = searchText(c);
    return needles.every((n) => hay.includes(n));
  });
  const activeCount = snap.cards.filter((c) => c.enabled).length;
  const upcoming = snap.cards
    .filter((c) => c.enabled && c.nextRunAt)
    .sort((x, y) => new Date(x.nextRunAt!).getTime() - new Date(y.nextRunAt!).getTime())
    .slice(0, 3);
  const attention = snap.failures + snap.incidents.open;
  const BOT = { connected: 'Connecté', disconnected: 'Déconnecté', unknown: 'Inconnu' } as const;
  return (
    <div className="space-y-6">
      <DiscordLinkStatus state={snap.discord} onRetry={() => void load()} busy={reading} lastOk={lastOk} />
      <section aria-label="Tableau de bord" className="space-y-3">
        <div className="card grid grid-cols-3 divide-white/5 p-1 sm:grid-cols-6 sm:divide-x">
          <Tile label="Actives" value={activeCount} />
          <Tile label="Désactivées" value={snap.cards.length - activeCount} />
          <Tile label="Envoyés · 7 j" value={snap.stats.sent7d} />
          <Tile label="Réussis · 7 j" value={snap.stats.ok7d} />
          <Tile
            label="À traiter"
            value={attention}
            tone={attention > 0 ? 'bad' : 'ok'}
            hint={attention > 0 ? 'Échecs ou incidents' : 'Rien à signaler'}
          />
          <Tile label="Bot" value={BOT[snap.stats.bot]} tone={snap.stats.bot === 'connected' ? 'ok' : 'bad'} />
        </div>
        <div className="card p-4">
          <p className="eyebrow">Prochaines exécutions</p>
          {upcoming.length === 0 ? (
            <p className="mt-1 text-sm text-dim">Aucune automatisation active : activez-en une avec l’interrupteur de sa carte.</p>
          ) : (
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-3">
              {upcoming.map((c) => (
                <li key={c.key} className="flex items-baseline justify-between gap-3">
                  <span className="truncate">{c.label}</span>
                  <span className="shrink-0 text-xs tabular-nums text-dim">{formatDate(c.nextRunAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {snap.canManage && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-3">
          <p className="text-sm text-dim">
            Préparez toutes les automatisations en quelques étapes : salon, rôles, modèles et horaires recommandés.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setWizard((w) => !w)} aria-expanded={wizard}>
            <GameIcon id="assistant-configuration" size={20} /> Configuration recommandée
          </button>
        </div>
      )}
      {snap.canManage && wizard && (
        <AutomationWizard
          csrfToken={csrfToken}
          cards={snap.cards}
          channels={snap.channels}
          suitable={snap.suitable}
          roles={snap.roles}
          onClose={() => setWizard(false)}
          onApplied={() => void load()}
        />
      )}
      {snap.canManage && <DiagnosticPanel csrfToken={csrfToken} />}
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
      <section className="card space-y-4 p-4 md:p-5" aria-label="Automatisations">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label htmlFor="auto-search" className="label">
              Rechercher
            </label>
            <div className="relative">
              <input
                id="auto-search"
                type="search"
                className="input"
                placeholder="Nom ou description"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div role="group" aria-label="Filtrer par état" className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'Toutes'],
                ['active', 'Actives'],
                ['inactive', 'Désactivées'],
                ['error', 'En erreur'],
              ] as const
            ).map(([value, text]) => (
              <button
                key={value}
                type="button"
                className={statusFilter === value ? 'btn btn-primary !py-1.5' : 'btn !py-1.5'}
                aria-pressed={statusFilter === value}
                onClick={() => setStatusFilter(value)}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
        <div role="tablist" aria-label="Catégories" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {[{ id: 'all', label: 'Toutes les catégories', icon: 'dashboard' as IconName }, ...CATEGORIES].map((c) => {
            const count = c.id === 'all' ? snap.cards.length : snap.cards.filter((x) => categoryOf(x) === c.id).length;
            if (c.id !== 'all' && count === 0) return null;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm lg:min-h-9 ${category === c.id ? 'border-crimson bg-crimson-deep/30 text-fg' : 'border-line text-dim hover:text-fg'}`}
                onClick={() => setCategory(c.id)}
              >
                <Icon name={c.icon} className="size-4" />
                {c.label}
                <span className="text-xs tabular-nums text-muted">{count}</span>
              </button>
            );
          })}
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-xs text-dim sm:grid-cols-2 lg:grid-cols-4" aria-label="Rôle de chaque bouton">
          <div>
            <dt className="inline text-fg">Prévisualiser</dt> <dd className="inline">rendu du message, rien n’est envoyé.</dd>
          </div>
          <div>
            <dt className="inline text-fg">Envoyer un test</dt> <dd className="inline">message d’exemple, données fictives.</dd>
          </div>
          <div>
            <dt className="inline text-fg">Exécuter maintenant</dt> <dd className="inline">message réel, données réelles.</dd>
          </div>
          <div>
            <dt className="inline text-fg">Enregistrer</dt> <dd className="inline">sauvegarde la configuration (dans Configurer).</dd>
          </div>
        </dl>
        {visible.length === 0 ? (
          <p className="text-sm text-dim">
            Aucune automatisation ne correspond à ces filtres.{' '}
            <button
              type="button"
              className="underline underline-offset-4 hover:text-signal"
              onClick={() => {
                setQuery('');
                setCategory('all');
                setStatusFilter('all');
              }}
            >
              Réinitialiser les filtres
            </button>
          </p>
        ) : (
          CATEGORIES.map((cat) => {
            const cards = visible.filter((c) => categoryOf(c) === cat.id);
            if (cards.length === 0) return null;
            return (
              <div key={cat.id} className="space-y-3" role="group" aria-labelledby={`g-${cat.id}`}>
                <h2 id={`g-${cat.id}`} className="flex items-center gap-2 pt-2 text-lg font-display font-medium">
                  <Icon name={cat.icon} className="size-5 text-dim" />
                  {cat.label}
                </h2>
                {cards.map((c) => (
                  <AutomationCard
                    key={`${c.key}-${version}`}
                    card={c}
                    snap={snap}
                    csrfToken={csrfToken}
                    onChanged={() => void load()}
                    model={models?.items.find((m) => m.key === c.key)}
                    modelStyles={models?.styles ?? []}
                  />
                ))}
              </div>
            );
          })
        )}
      </section>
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
