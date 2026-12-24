'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { DiscordEmbedPreview, bannerPath, type PreviewMessage } from './discord-embed-preview';
import { ErrorBox, Loading } from './ui/states';
import { GameIcon } from './ui/game-icon';

// ------------------------------------------------------------------------------------------------------------ types (réponses des API)

type State = 'archived' | 'stopped' | 'disabled' | 'attention' | 'active';
interface Upcoming {
  at: string;
  outcome: 'planned' | 'quiet' | 'filtered' | 'conditions';
  reasons: string[];
  deliveredAt?: string;
}
interface Row {
  key: string;
  label: string;
  group: string;
  description: string;
  displayName: string | null;
  state: State;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  consecutiveFailures: number;
  autoStop: { at: string; code: string; label: string; advice: string } | null;
  archivedAt: string | null;
  conditions: number;
  conditionMode: 'AND' | 'OR';
  hasWorkshop: boolean;
  quiet: string | null;
  maxRuns: number | null;
  next: Upcoming | null;
  lastRun: { status: string; at: string; error: string | null } | null;
}
interface Field {
  name: string;
  value: string;
  inline: boolean;
}
interface Button {
  label: string;
  path: string;
}
interface Workshop {
  banner: string | null;
  thumbnail: string | null;
  fields: Field[];
  buttons: Button[];
  closing: string | null;
}
type Condition =
  | { kind: 'weekday'; days: number[] }
  | { kind: 'hour_between'; from: string; to: string }
  | { kind: 'month_day'; from: number; to: number }
  | { kind: 'min_items'; min: number };
interface Template {
  id: string;
  name: string;
  workshop: Workshop;
}
interface Overview {
  canManage: boolean;
  canAdvanced: boolean;
  autoStopAfter: number;
  rows: Row[];
  templates: Template[];
  catalogue: {
    conditionKinds: { kind: Condition['kind']; label: string; help: string; phase: 'before' | 'after' }[];
    priorities: { value: 'LOW' | 'NORMAL' | 'HIGH'; label: string }[];
    banners: string[];
    siteLinks: { path: string; label: string }[];
    icons: string[];
    variables: Record<string, string>;
    limits: { fields: number; buttons: number };
  };
  errorLabels: Record<string, string>;
  errorAdvice: Record<string, string>;
}
interface Run {
  id: string;
  kind: 'SCHEDULED' | 'TEST' | 'MANUAL';
  status: 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED';
  scheduledFor: string;
  sentAt: string | null;
  attempts: number;
  error: { code: string; label: string } | null;
  detail: string | null;
}
interface Detail {
  key: string;
  label: string;
  smart: {
    displayName: string | null;
    description: string | null;
    priority: 'LOW' | 'NORMAL' | 'HIGH';
    maxRuns: number | null;
    quietStart: string | null;
    quietEnd: string | null;
    conditionMode: 'AND' | 'OR';
    conditions: Condition[];
    workshop: Workshop;
    archivedAt: string | null;
    consecutiveFailures: number;
    autoStoppedAt: string | null;
    autoStopReason: string | null;
  };
  config: {
    enabled: boolean;
    channelId: string | null;
    title: string | null;
    body: string | null;
    color: number | null;
    delivery: 'full' | 'anonymous';
    days: number[];
    windowStart: string | null;
    windowEnd: string | null;
  };
  rule: { when: string; conditions: string[]; then: string; notes: string[] };
  issues: { code: string; level: 'error' | 'warning'; message: string }[];
  simulation: {
    verdict: 'ready' | 'blocked' | 'disabled';
    checks: { code: string; ok: boolean; label: string }[];
    channelUsage: { sentLastHour: number; limit: number };
    upcoming: Upcoming[];
    autoStop: { at: string; label: string; advice: string; failures: number } | null;
  } | null;
  export: unknown;
  runs: Run[];
}
interface PreviewResult {
  message: PreviewMessage;
  issues: { level: 'error' | 'warning'; message: string }[];
}

const STATE_LABEL: Record<State, string> = {
  active: 'Active',
  attention: 'À surveiller',
  stopped: 'Arrêtée automatiquement',
  archived: 'Archivée',
  disabled: 'Désactivée',
};
const STATE_TONE: Record<State, string> = {
  active: 'border-ok/50 text-ok',
  attention: 'border-gold/50 text-gold',
  stopped: 'border-crimson/60 text-signal',
  archived: 'border-line text-dim',
  disabled: 'border-line text-dim',
};
const OUTCOME: Record<Upcoming['outcome'], string> = {
  planned: 'Sera exécutée',
  quiet: 'Repoussée (heures silencieuses)',
  filtered: 'Écartée (jours / plage)',
  conditions: 'Écartée (conditions)',
};
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const hexOf = (n: number | null): string => (n === null ? '#5865f2' : `#${n.toString(16).padStart(6, '0')}`);
const emptyWorkshop: Workshop = { banner: null, thumbnail: null, fields: [], buttons: [], closing: null };
const download = (name: string, data: unknown) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

// ------------------------------------------------------------------------------------------------------------ page

export function SmartStudio({ csrfToken }: { csrfToken: string }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | State>('all');
  const editorRef = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    const r = await api<Overview>('/api/admin/automation/smart', csrfToken);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const count = (s: State) => data.rows.filter((r) => r.state === s).length;
  const visible = data.rows.filter((r) => filter === 'all' || r.state === filter);
  const open = (key: string) => {
    setSelected(key);
    setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  return (
    <div className="space-y-6">
      <section aria-label="Supervision" className="space-y-3">
        <div className="card grid grid-cols-2 gap-px p-1 sm:grid-cols-5">
          {(['active', 'attention', 'stopped', 'disabled', 'archived'] as State[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(filter === s ? 'all' : s)}
              aria-pressed={filter === s}
              className={`rounded-md px-3 py-2 text-left transition-colors hover:bg-white/5 ${filter === s ? 'bg-white/10' : ''}`}
            >
              <span className="block text-2xl font-semibold tabular-nums">{count(s)}</span>
              <span className="text-xs text-dim">{STATE_LABEL[s]}</span>
            </button>
          ))}
        </div>
        {count('stopped') > 0 && (
          <div role="alert" className="flex items-start gap-3 rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
            <GameIcon id="erreur-verrou" size={40} />
            <p>
              {count('stopped')} automatisation(s) arrêtée(s) automatiquement après {data.autoStopAfter} échecs consécutifs : le moteur
              n’envoie plus rien tant que vous ne les avez pas reprises. Ouvrez la fiche pour lire la cause et le remède.
            </p>
          </div>
        )}
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3" aria-label="Automatisations">
          {visible.map((r) => (
            <li key={r.key} className={`card flex flex-col gap-2 p-3 ${selected === r.key ? 'ring-1 ring-gold/60' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.displayName ?? r.label}</p>
                  {r.displayName && <p className="truncate text-xs text-dim">{r.label}</p>}
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${STATE_TONE[r.state]}`}>{STATE_LABEL[r.state]}</span>
              </div>
              <p className="line-clamp-2 text-xs text-dim">{r.description}</p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-dim">Prochaine</dt>
                <dd className="tabular-nums">{r.next ? `${formatDate(r.next.at)} · ${OUTCOME[r.next.outcome]}` : '—'}</dd>
                <dt className="text-dim">Dernière</dt>
                <dd className="tabular-nums">
                  {r.lastRun ? `${r.lastRun.status === 'SENT' ? 'Envoyée' : 'Échec'} · ${formatDate(r.lastRun.at)}` : '—'}
                </dd>
                <dt className="text-dim">Conditions</dt>
                <dd>{r.conditions ? `${r.conditions} (${r.conditionMode === 'AND' ? 'ET' : 'OU'})` : 'aucune'}</dd>
                <dt className="text-dim">Échecs d’affilée</dt>
                <dd className={r.consecutiveFailures > 0 ? 'text-signal' : ''}>
                  {r.consecutiveFailures} / {data.autoStopAfter}
                </dd>
              </dl>
              {r.autoStop && (
                <p className="rounded-md border border-crimson/40 bg-crimson/10 p-2 text-xs">
                  <strong>{r.autoStop.label}.</strong> {r.autoStop.advice}
                </p>
              )}
              <button type="button" className="btn mt-auto !py-1.5" onClick={() => open(r.key)}>
                Ouvrir l’éditeur
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div ref={editorRef} className="scroll-mt-4">
        {selected ? (
          <Editor
            key={selected}
            automation={selected}
            overview={data}
            csrfToken={csrfToken}
            onChanged={() => void load()}
            onOpen={(k) => setSelected(k)}
          />
        ) : (
          <p className="rounded-lg border border-dashed border-line p-4 text-sm text-dim">
            Choisissez une automatisation ci-dessus pour ouvrir son éditeur : QUAND, SI, ALORS, aperçu, atelier de message, historique et
            transfert.
          </p>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------ éditeur

type Tab = 'when' | 'if' | 'then' | 'preview' | 'workshop' | 'history' | 'transfer';
const TABS: { id: Tab; label: string }[] = [
  { id: 'when', label: 'QUAND' },
  { id: 'if', label: 'SI' },
  { id: 'then', label: 'ALORS' },
  { id: 'preview', label: 'APERÇU' },
  { id: 'workshop', label: 'Atelier du message' },
  { id: 'history', label: 'Historique' },
  { id: 'transfer', label: 'Transfert' },
];

function Editor({
  automation,
  overview,
  csrfToken,
  onChanged,
  onOpen,
}: {
  automation: string;
  overview: Overview;
  csrfToken: string;
  onChanged: () => void;
  onOpen: (key: string) => void;
}) {
  const fb = useFeedback();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('when');
  const [busy, setBusy] = useState(false);
  // État du formulaire (SMART)
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH'>('NORMAL');
  const [maxRuns, setMaxRuns] = useState('');
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [mode, setMode] = useState<'AND' | 'OR'>('AND');
  const [conditions, setConditions] = useState<Condition[]>([]);
  // Atelier
  const [workshop, setWorkshop] = useState<Workshop>(emptyWorkshop);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<'full' | 'anonymous'>('full');

  const load = useCallback(async () => {
    const r = await api<Detail>(`/api/admin/automation/${automation}/smart`, csrfToken);
    if (!r.ok) return setError(r.message);
    const d = r.data;
    setError(null);
    setDetail(d);
    setDisplayName(d.smart.displayName ?? '');
    setDescription(d.smart.description ?? '');
    setPriority(d.smart.priority);
    setMaxRuns(d.smart.maxRuns === null ? '' : String(d.smart.maxRuns));
    setQuietStart(d.smart.quietStart ?? '');
    setQuietEnd(d.smart.quietEnd ?? '');
    setMode(d.smart.conditionMode);
    setConditions(d.smart.conditions);
    setWorkshop(d.smart.workshop);
    setTitle(d.config.title ?? '');
    setBody(d.config.body ?? '');
    setColor(d.config.color === null ? null : hexOf(d.config.color));
    setDelivery(d.config.delivery);
  }, [automation, csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const row = overview.rows.find((r) => r.key === automation)!;
  const can = overview.canManage;
  const quiet = quietStart && quietEnd ? { quietStart, quietEnd } : { quietStart: null, quietEnd: null };

  async function saveSmart(extra: Record<string, unknown> = {}) {
    setBusy(true);
    const r = await api<{ issues: { level: string; message: string }[] }>(`/api/admin/automation/${automation}/smart`, csrfToken, {
      method: 'PUT',
      json: {
        displayName: displayName.trim() || null,
        description: description.trim() || null,
        priority,
        maxRuns: maxRuns.trim() === '' ? null : Number(maxRuns),
        ...quiet,
        conditionMode: mode,
        conditions,
        ...extra,
      },
    });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    const warn = r.data.issues.find((i) => i.level === 'warning');
    fb.success(warn ? `Enregistré. Attention : ${warn.message}` : 'Réglages enregistrés.');
    await load();
    onChanged();
  }

  async function saveMessage() {
    setBusy(true);
    const patch = await api(`/api/admin/automation/${automation}`, csrfToken, {
      method: 'PUT',
      json: { title: title.trim() || null, body: body.trim() || null, color: color === null ? null : parseInt(color.slice(1), 16) },
    });
    if (!patch.ok) {
      setBusy(false);
      return fb.error(patch.message);
    }
    setBusy(false);
    await saveSmart({ workshop });
  }

  async function act(json: Record<string, unknown>, okText: string) {
    setBusy(true);
    const r = await api(`/api/admin/automation/${automation}/smart`, csrfToken, { method: 'POST', json });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    fb.success(okText);
    await load();
    onChanged();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!detail) return <Loading />;
  return (
    <section className="card space-y-4 p-4" aria-label={`Éditeur : ${detail.label}`}>
      <header className="flex flex-wrap items-center gap-3">
        <GameIcon id="assistant-configuration" size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{displayName.trim() || detail.label}</h2>
          <p className="text-xs text-dim">
            {detail.label} · {STATE_LABEL[row.state]} · {detail.config.enabled ? 'activée' : 'désactivée'}
          </p>
        </div>
        {row.state === 'stopped' && can && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void act({ action: 'resume' }, 'Reprise effectuée : réactivez l’automatisation dans le centre quand la cause est corrigée.')
            }
          >
            Reprendre
          </button>
        )}
      </header>
      {detail.smart.autoStoppedAt && (
        <div role="alert" className="rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
          <p className="font-medium">
            Arrêtée automatiquement le {formatDate(detail.smart.autoStoppedAt)} après {overview.autoStopAfter} échecs consécutifs.
          </p>
          <p className="mt-1">
            <strong>Cause :</strong> {row.autoStop?.label}. <strong>Que faire :</strong> {row.autoStop?.advice}
          </p>
          <p className="mt-1 text-xs text-dim">
            « Reprendre » remet le compteur à zéro et laisse l’automatisation désactivée : rien n’est envoyé tant que vous ne l’avez pas
            réactivée.
          </p>
        </div>
      )}
      <div role="tablist" aria-label="Sections" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`rounded-t-md px-3 py-2 text-sm transition-colors ${tab === t.id ? 'bg-white/10 text-white' : 'text-dim hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-4">
        {detail.issues.length > 0 && (
          <ul className="space-y-1" aria-label="Contrôles de configuration">
            {detail.issues.map((i) => (
              <li
                key={i.code}
                className={`rounded-md border px-3 py-2 text-sm ${i.level === 'error' ? 'border-crimson/40 text-signal' : 'border-gold/40 text-gold'}`}
              >
                {i.message}
              </li>
            ))}
          </ul>
        )}
        {tab === 'when' && (
          <When
            detail={detail}
            can={can}
            busy={busy}
            overview={overview}
            state={{
              displayName,
              setDisplayName,
              description,
              setDescription,
              priority,
              setPriority,
              maxRuns,
              setMaxRuns,
              quietStart,
              setQuietStart,
              quietEnd,
              setQuietEnd,
            }}
            onSave={() => void saveSmart()}
          />
        )}
        {tab === 'if' && (
          <If
            overview={overview}
            can={can}
            busy={busy}
            mode={mode}
            setMode={setMode}
            conditions={conditions}
            setConditions={setConditions}
            detail={detail}
            onSave={() => void saveSmart()}
          />
        )}
        {tab === 'then' && <Then detail={detail} onWorkshop={() => setTab('workshop')} />}
        {tab === 'preview' && <Preview detail={detail} />}
        {tab === 'workshop' && (
          <WorkshopTab
            automation={automation}
            csrfToken={csrfToken}
            overview={overview}
            workshop={workshop}
            setWorkshop={setWorkshop}
            title={title}
            setTitle={setTitle}
            body={body}
            setBody={setBody}
            color={color}
            setColor={setColor}
            delivery={delivery}
            canAdvanced={overview.canAdvanced && can}
            busy={busy}
            onSave={() => void saveMessage()}
            onChanged={onChanged}
          />
        )}
        {tab === 'history' && <History detail={detail} overview={overview} />}
        {tab === 'transfer' && (
          <Transfer
            detail={detail}
            overview={overview}
            automation={automation}
            can={can}
            busy={busy}
            archived={detail.smart.archivedAt !== null}
            onAct={(json, text) => void act(json, text)}
            onOpen={onOpen}
          />
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------------------ QUAND

function Labeled({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-dim">{hint}</span>}
    </label>
  );
}

function When({
  detail,
  can,
  busy,
  overview,
  state: s,
  onSave,
}: {
  detail: Detail;
  can: boolean;
  busy: boolean;
  overview: Overview;
  state: {
    displayName: string;
    setDisplayName: (v: string) => void;
    description: string;
    setDescription: (v: string) => void;
    priority: 'LOW' | 'NORMAL' | 'HIGH';
    setPriority: (v: 'LOW' | 'NORMAL' | 'HIGH') => void;
    maxRuns: string;
    setMaxRuns: (v: string) => void;
    quietStart: string;
    setQuietStart: (v: string) => void;
    quietEnd: string;
    setQuietEnd: (v: string) => void;
  };
  onSave: () => void;
}) {
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-md bg-white/5 p-3 text-sm">
        <GameIcon id="regle-planifiee" size={24} />
        <span>
          <strong>QUAND :</strong> {detail.rule.when || 'selon la programmation de l’automatisation'}.{' '}
          <span className="text-dim">
            Jours, plage horaire et salon se règlent dans le centre d’automatisation ; ici, le nom, la priorité et les garde-fous.
          </span>
        </span>
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <Labeled label="Nom affiché" hint="Facultatif : remplace le nom d’origine dans vos tableaux (80 caractères).">
          <input
            className="input w-full"
            maxLength={80}
            value={s.displayName}
            disabled={!can}
            onChange={(e) => s.setDisplayName(e.target.value)}
          />
        </Labeled>
        <Labeled label="Description" hint="Pour vous et vos collègues (300 caractères) ; jamais publiée sur Discord.">
          <input
            className="input w-full"
            maxLength={300}
            value={s.description}
            disabled={!can}
            onChange={(e) => s.setDescription(e.target.value)}
          />
        </Labeled>
        <Labeled label="Priorité">
          <select
            className="input w-full"
            value={s.priority}
            disabled={!can}
            onChange={(e) => s.setPriority(e.target.value as typeof s.priority)}
          >
            {overview.catalogue.priorities.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label="Nombre maximal d’envois" hint="Vide = illimité. Au-delà, l’automatisation n’envoie plus rien.">
          <input
            className="input w-full"
            inputMode="numeric"
            value={s.maxRuns}
            disabled={!can}
            onChange={(e) => s.setMaxRuns(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </Labeled>
        <Labeled label="Heures silencieuses : début" hint="Aucun envoi pendant la plage (heure de Paris) ; il est repoussé à sa fin.">
          <input
            type="time"
            className="input w-full"
            value={s.quietStart}
            disabled={!can}
            onChange={(e) => s.setQuietStart(e.target.value)}
          />
        </Labeled>
        <Labeled label="Heures silencieuses : fin">
          <input type="time" className="input w-full" value={s.quietEnd} disabled={!can} onChange={(e) => s.setQuietEnd(e.target.value)} />
        </Labeled>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-dim">
        {detail.rule.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      {can && (
        <button type="button" className="btn" disabled={busy} onClick={onSave}>
          Enregistrer
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------ SI

function If({
  overview,
  can,
  busy,
  mode,
  setMode,
  conditions,
  setConditions,
  detail,
  onSave,
}: {
  overview: Overview;
  can: boolean;
  busy: boolean;
  mode: 'AND' | 'OR';
  setMode: (m: 'AND' | 'OR') => void;
  conditions: Condition[];
  setConditions: (c: Condition[]) => void;
  detail: Detail;
  onSave: () => void;
}) {
  const update = (i: number, c: Condition) => setConditions(conditions.map((x, j) => (j === i ? c : x)));
  const add = (kind: Condition['kind']) => {
    const fresh: Record<Condition['kind'], Condition> = {
      weekday: { kind: 'weekday', days: [1, 2, 3, 4, 5] },
      hour_between: { kind: 'hour_between', from: '08:00', to: '22:00' },
      month_day: { kind: 'month_day', from: 1, to: 15 },
      min_items: { kind: 'min_items', min: 1 },
    };
    if (conditions.length < 8) setConditions([...conditions, fresh[kind]]);
  };
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-white/5 p-3 text-sm">
        <strong>SI :</strong>{' '}
        {conditions.length === 0
          ? 'aucune condition : l’automatisation s’exécute à chaque occurrence.'
          : conditions.map((c) => conditionText(c)).join(mode === 'AND' ? ' ET ' : ' OU ')}
        .
      </p>
      <fieldset className="flex flex-wrap items-center gap-3 text-sm">
        <legend className="sr-only">Combinaison des conditions</legend>
        <span className="font-medium">Combiner avec</span>
        {(['AND', 'OR'] as const).map((m) => (
          <label key={m} className="flex items-center gap-1.5">
            <input type="radio" name="mode" checked={mode === m} disabled={!can} onChange={() => setMode(m)} />
            {m === 'AND' ? 'ET : toutes doivent être remplies' : 'OU : une suffit'}
          </label>
        ))}
      </fieldset>
      <ul className="space-y-2">
        {conditions.map((c, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3 rounded-md border border-line p-3">
            <GameIcon id="regle-declencheur" size={28} />
            <span className="w-44 shrink-0 text-sm font-medium">
              {overview.catalogue.conditionKinds.find((k) => k.kind === c.kind)?.label}
            </span>
            <ConditionInputs c={c} disabled={!can} onChange={(n) => update(i, n)} />
            {can && (
              <button
                type="button"
                className="btn-quiet ml-auto text-sm"
                onClick={() => setConditions(conditions.filter((_, j) => j !== i))}
              >
                Retirer
              </button>
            )}
          </li>
        ))}
      </ul>
      {can && conditions.length < 8 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Ajouter une condition">
          {overview.catalogue.conditionKinds.map((k) => (
            <button key={k.kind} type="button" className="btn-quiet text-sm" title={k.help} onClick={() => add(k.kind)}>
              + {k.label}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-dim">
        Les conditions du catalogue sont évaluées par le moteur existant ; « nombre minimal d’éléments » est vérifiée après la lecture des
        données. Aucune condition ne donne accès à un montant, un rôle ou un membre.
      </p>
      {detail.simulation && detail.simulation.upcoming.some((u) => u.outcome === 'conditions') && (
        <p className="text-xs text-gold">Avec ces conditions, certaines prochaines occurrences seront écartées (voir l’onglet APERÇU).</p>
      )}
      {can && (
        <button type="button" className="btn" disabled={busy} onClick={onSave}>
          Enregistrer
        </button>
      )}
    </div>
  );
}

function conditionText(c: Condition): string {
  switch (c.kind) {
    case 'weekday':
      return `le jour est ${c.days.map((d) => DAY_NAMES[d - 1]).join(', ')}`;
    case 'hour_between':
      return `l’heure est entre ${c.from} et ${c.to}`;
    case 'month_day':
      return c.from === c.to ? `on est le ${c.from} du mois` : `on est entre le ${c.from} et le ${c.to} du mois`;
    case 'min_items':
      return `il y a au moins ${c.min} élément(s)`;
  }
}

function ConditionInputs({ c, disabled, onChange }: { c: Condition; disabled: boolean; onChange: (c: Condition) => void }) {
  if (c.kind === 'weekday')
    return (
      <div className="flex gap-1" role="group" aria-label="Jours">
        {DAYS.map((d, i) => {
          const on = c.days.includes(i + 1);
          return (
            <button
              key={i}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              aria-label={DAY_NAMES[i]}
              onClick={() => {
                const days = on ? c.days.filter((x) => x !== i + 1) : [...c.days, i + 1].sort();
                if (days.length) onChange({ kind: 'weekday', days });
              }}
              className={`size-9 rounded-md border text-sm ${on ? 'border-gold bg-gold/15 text-gold' : 'border-line text-dim'}`}
            >
              {d}
            </button>
          );
        })}
      </div>
    );
  if (c.kind === 'hour_between')
    return (
      <div className="flex items-center gap-2 text-sm">
        <input
          type="time"
          aria-label="De"
          className="input"
          disabled={disabled}
          value={c.from}
          onChange={(e) => onChange({ ...c, from: e.target.value })}
        />
        <span>à</span>
        <input
          type="time"
          aria-label="À"
          className="input"
          disabled={disabled}
          value={c.to}
          onChange={(e) => onChange({ ...c, to: e.target.value })}
        />
      </div>
    );
  if (c.kind === 'month_day')
    return (
      <div className="flex items-center gap-2 text-sm">
        <input
          type="number"
          min={1}
          max={31}
          aria-label="Du jour"
          className="input w-20"
          disabled={disabled}
          value={c.from}
          onChange={(e) => onChange({ ...c, from: Number(e.target.value) })}
        />
        <span>au</span>
        <input
          type="number"
          min={1}
          max={31}
          aria-label="Au jour"
          className="input w-20"
          disabled={disabled}
          value={c.to}
          onChange={(e) => onChange({ ...c, to: Number(e.target.value) })}
        />
      </div>
    );
  return (
    <input
      type="number"
      min={1}
      max={1000}
      aria-label="Nombre minimal"
      className="input w-24"
      disabled={disabled}
      value={c.min}
      onChange={(e) => onChange({ kind: 'min_items', min: Number(e.target.value) })}
    />
  );
}

// ------------------------------------------------------------------------------------------------------------ ALORS et APERÇU

function Then({ detail, onWorkshop }: { detail: Detail; onWorkshop: () => void }) {
  return (
    <div className="space-y-3">
      <p className="rounded-md bg-white/5 p-3 text-sm">
        <strong>ALORS :</strong> {detail.rule.then}.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-dim">
        <li>Salon : {detail.config.channelId ? 'choisi' : 'aucun (à choisir dans le centre d’automatisation)'}.</li>
        <li>Diffusion : {detail.config.delivery === 'anonymous' ? 'anonymisée (aucune donnée dans le message)' : 'message complet'}.</li>
        <li>Le moteur ne modifie jamais l’argent, les rôles ni les sanctions.</li>
      </ul>
      <button type="button" className="btn" onClick={onWorkshop}>
        Personnaliser le message
      </button>
    </div>
  );
}

function Preview({ detail }: { detail: Detail }) {
  const sim = detail.simulation;
  if (!sim) return <p className="text-sm text-dim">Simulation indisponible.</p>;
  return (
    <div className="space-y-4">
      <p
        className={`rounded-md border p-3 text-sm ${sim.verdict === 'ready' ? 'border-ok/50 text-ok' : sim.verdict === 'blocked' ? 'border-crimson/50 text-signal' : 'border-line text-dim'}`}
      >
        {sim.verdict === 'ready'
          ? 'Prête : rien ne bloque l’envoi.'
          : sim.verdict === 'blocked'
            ? 'Bloquée : corrigez les points en rouge.'
            : 'Désactivée : rien ne serait envoyé.'}
        <span className="ml-2 text-xs text-dim">Simulation : aucune écriture, aucun envoi.</span>
      </p>
      <ul className="space-y-1 text-sm" aria-label="Contrôles">
        {sim.checks.map((c) => (
          <li key={c.code} className={c.ok ? 'text-dim' : 'text-signal'}>
            {c.ok ? '✓' : '✗'} {c.label}
          </li>
        ))}
      </ul>
      <h3 className="text-sm font-medium">Prochaines exécutions</h3>
      <ul className="space-y-1.5" aria-label="Prochaines exécutions">
        {sim.upcoming.map((u) => (
          <li key={u.at} className="flex flex-wrap items-center gap-x-3 rounded-md border border-line px-3 py-1.5 text-sm">
            <span className="tabular-nums">{formatDate(u.at)}</span>
            <span className={u.outcome === 'planned' ? 'text-ok' : 'text-gold'}>{OUTCOME[u.outcome]}</span>
            {u.deliveredAt && <span className="text-xs text-dim">envoi à {formatDate(u.deliveredAt)}</span>}
            {u.reasons.length > 0 && <span className="text-xs text-dim">{u.reasons.join(' · ')}</span>}
          </li>
        ))}
        {sim.upcoming.length === 0 && (
          <li className="text-sm text-dim">Aucune occurrence à venir (automatisation désactivée ou sans programmation).</li>
        )}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------ Atelier

function WorkshopTab({
  automation,
  csrfToken,
  overview,
  workshop,
  setWorkshop,
  title,
  setTitle,
  body,
  setBody,
  color,
  setColor,
  delivery,
  canAdvanced,
  busy,
  onSave,
  onChanged,
}: {
  automation: string;
  csrfToken: string;
  overview: Overview;
  workshop: Workshop;
  setWorkshop: (w: Workshop) => void;
  title: string;
  setTitle: (v: string) => void;
  body: string;
  setBody: (v: string) => void;
  color: string | null;
  setColor: (v: string | null) => void;
  delivery: 'full' | 'anonymous';
  canAdvanced: boolean;
  busy: boolean;
  onSave: () => void;
  onChanged: () => void;
}) {
  const fb = useFeedback();
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [tplName, setTplName] = useState('');
  const [iconQuery, setIconQuery] = useState('');
  const payload = useMemo(
    () => ({
      workshop,
      title: title.trim() || null,
      body: body.trim() || null,
      color: color === null ? null : parseInt(color.slice(1), 16),
      delivery,
    }),
    [workshop, title, body, color, delivery],
  );
  useEffect(() => {
    const t = setTimeout(() => {
      void api<PreviewResult>(`/api/admin/automation/${automation}/smart/preview`, csrfToken, { method: 'POST', json: payload }).then(
        (r) => {
          if (r.ok) setPreview(r.data);
          else setPreview({ message: { embeds: [] }, issues: [{ level: 'error', message: r.message }] });
        },
      );
    }, 350);
    return () => clearTimeout(t);
  }, [automation, csrfToken, payload]);

  const set = (patch: Partial<Workshop>) => setWorkshop({ ...workshop, ...patch });
  const lim = overview.catalogue.limits;
  const icons = overview.catalogue.icons.filter((i) => !iconQuery || i.includes(iconQuery.toLowerCase())).slice(0, 60);
  const vars = Object.keys(overview.catalogue.variables)
    .map((v) => `{${v}}`)
    .join(' ');
  const blocked = preview?.issues.some((i) => i.level === 'error') ?? false;

  async function saveTemplate() {
    const r = await api(`/api/admin/automation/workshop-templates`, csrfToken, { method: 'POST', json: { name: tplName, workshop } });
    if (!r.ok) return fb.error(r.message);
    fb.success('Modèle enregistré.');
    setTplName('');
    onChanged();
  }
  function applyTemplate(id: string) {
    const t = overview.templates.find((x) => x.id === id);
    if (t) {
      setWorkshop(t.workshop);
      fb.info('Modèle chargé dans l’éditeur : enregistrez pour l’appliquer.');
    }
  }
  async function deleteTemplate(id: string) {
    const r = await api(`/api/admin/automation/workshop-templates/${id}`, csrfToken, { method: 'DELETE' });
    if (!r.ok) return fb.error(r.message);
    fb.success('Modèle supprimé.');
    onChanged();
  }

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="space-y-4">
        {!canAdvanced && (
          <p className="rounded-md border border-gold/40 p-3 text-sm text-gold">
            L’atelier du message exige la permission « réglages avancés » : l’aperçu reste consultable.
          </p>
        )}
        <fieldset disabled={!canAdvanced} className="space-y-4">
          <Labeled label="Titre" hint={`Variables : ${vars}`}>
            <input className="input w-full" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Labeled>
          <Labeled label="Description d’introduction">
            <textarea className="input min-h-20 w-full" maxLength={800} value={body} onChange={(e) => setBody(e.target.value)} />
          </Labeled>
          <div className="flex flex-wrap items-center gap-3">
            <Labeled label="Couleur">
              <input
                type="color"
                className="h-9 w-16 rounded border border-line bg-transparent"
                value={color ?? '#5865f2'}
                onChange={(e) => setColor(e.target.value)}
              />
            </Labeled>
            {color !== null && (
              <button type="button" className="btn-quiet text-sm" onClick={() => setColor(null)}>
                Couleur d’origine
              </button>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Bannière</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Bannière">
              <button
                type="button"
                role="radio"
                aria-checked={workshop.banner === null}
                onClick={() => set({ banner: null })}
                className={`flex aspect-[1024/427] items-center justify-center rounded border text-xs ${workshop.banner === null ? 'border-gold text-gold' : 'border-line text-dim'}`}
              >
                Aucune
              </button>
              {overview.catalogue.banners.map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={workshop.banner === b}
                  aria-label={`Bannière ${b}`}
                  onClick={() => set({ banner: b })}
                  className={`overflow-hidden rounded border ${workshop.banner === b ? 'border-gold ring-1 ring-gold' : 'border-line'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniature locale du catalogue */}
                  <img
                    src={bannerPath(b)}
                    alt=""
                    width={256}
                    height={107}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[1024/427] w-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Icône (vignette)</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input"
                placeholder="Filtrer les icônes"
                aria-label="Filtrer les icônes"
                value={iconQuery}
                onChange={(e) => setIconQuery(e.target.value)}
              />
              {workshop.thumbnail && (
                <button type="button" className="btn-quiet text-sm" onClick={() => set({ thumbnail: null })}>
                  Retirer l’icône
                </button>
              )}
            </div>
            <div className="grid max-h-44 grid-cols-6 gap-1.5 overflow-y-auto sm:grid-cols-8" role="radiogroup" aria-label="Icône">
              {icons.map((i) => (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={workshop.thumbnail === i}
                  aria-label={i}
                  title={i}
                  onClick={() => set({ thumbnail: i })}
                  className={`flex aspect-square items-center justify-center rounded border ${workshop.thumbnail === i ? 'border-gold bg-gold/10' : 'border-line'}`}
                >
                  <GameIcon id={i} size={32} />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">
              Champs personnalisés ({workshop.fields.length}/{lim.fields})
            </p>
            {workshop.fields.map((f, i) => (
              <div key={i} className="grid gap-2 rounded-md border border-line p-2">
                <input
                  className="input w-full"
                  placeholder="Nom du champ"
                  aria-label={`Nom du champ ${i + 1}`}
                  maxLength={60}
                  value={f.name}
                  onChange={(e) => set({ fields: workshop.fields.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                />
                <textarea
                  className="input min-h-14 w-full"
                  placeholder="Valeur (variables autorisées)"
                  aria-label={`Valeur du champ ${i + 1}`}
                  maxLength={300}
                  value={f.value}
                  onChange={(e) => set({ fields: workshop.fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })}
                />
                <div className="flex items-center justify-between text-sm">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={f.inline}
                      onChange={(e) => set({ fields: workshop.fields.map((x, j) => (j === i ? { ...x, inline: e.target.checked } : x)) })}
                    />
                    Sur la même ligne
                  </label>
                  <button type="button" className="btn-quiet" onClick={() => set({ fields: workshop.fields.filter((_, j) => j !== i) })}>
                    Retirer
                  </button>
                </div>
              </div>
            ))}
            {workshop.fields.length < lim.fields && (
              <button
                type="button"
                className="btn-quiet text-sm"
                onClick={() => set({ fields: [...workshop.fields, { name: '', value: '', inline: false }] })}
              >
                + Ajouter un champ
              </button>
            )}
          </div>

          <Labeled
            label="Phrase de clôture"
            hint="Ajoutée sous la description. Le pied de page garde le repère anti-doublon et ne change pas."
          >
            <textarea
              className="input min-h-14 w-full"
              maxLength={300}
              value={workshop.closing ?? ''}
              onChange={(e) => set({ closing: e.target.value || null })}
            />
          </Labeled>

          <div className="space-y-2">
            <p className="text-sm font-medium">
              Boutons autorisés ({workshop.buttons.length}/{lim.buttons}){' '}
              <span className="font-normal text-dim">— liens vers des pages du site uniquement</span>
            </p>
            {workshop.buttons.map((b, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input
                  className="input w-40"
                  maxLength={40}
                  aria-label={`Libellé du bouton ${i + 1}`}
                  value={b.label}
                  onChange={(e) => set({ buttons: workshop.buttons.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                />
                <select
                  className="input"
                  aria-label={`Page du bouton ${i + 1}`}
                  value={b.path}
                  onChange={(e) => set({ buttons: workshop.buttons.map((x, j) => (j === i ? { ...x, path: e.target.value } : x)) })}
                >
                  {overview.catalogue.siteLinks.map((l) => (
                    <option key={l.path} value={l.path}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-quiet" onClick={() => set({ buttons: workshop.buttons.filter((_, j) => j !== i) })}>
                  Retirer
                </button>
              </div>
            ))}
            {workshop.buttons.length < lim.buttons && (
              <button
                type="button"
                className="btn-quiet text-sm"
                onClick={() => set({ buttons: [...workshop.buttons, { label: 'Ouvrir', path: overview.catalogue.siteLinks[0]!.path }] })}
              >
                + Ajouter un bouton
              </button>
            )}
          </div>
        </fieldset>

        <div className="space-y-2 rounded-md border border-line p-3">
          <p className="text-sm font-medium">Modèles enregistrés</p>
          <ul className="space-y-1" aria-label="Modèles">
            {overview.templates.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <GameIcon id="modele-minimal" size={20} />
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <button type="button" className="btn-quiet" disabled={!canAdvanced} onClick={() => applyTemplate(t.id)}>
                  Charger
                </button>
                <button type="button" className="btn-quiet" disabled={!canAdvanced} onClick={() => void deleteTemplate(t.id)}>
                  Supprimer
                </button>
              </li>
            ))}
            {overview.templates.length === 0 && <li className="text-sm text-dim">Aucun modèle pour l’instant.</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            <input
              className="input min-w-40 flex-1"
              placeholder="Nom du modèle"
              aria-label="Nom du modèle"
              maxLength={60}
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
            />
            <button type="button" className="btn" disabled={!canAdvanced || !tplName.trim()} onClick={() => void saveTemplate()}>
              Enregistrer comme modèle
            </button>
          </div>
        </div>
        {canAdvanced && (
          <button type="button" className="btn" disabled={busy || blocked} onClick={onSave}>
            Enregistrer le message
          </button>
        )}
      </div>

      <div className="space-y-3 xl:sticky xl:top-4 xl:self-start">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Aperçu immédiat</h3>
          <div role="group" aria-label="Appareil" className="flex gap-1 text-sm">
            {(['desktop', 'phone'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={device === d}
                onClick={() => setDevice(d)}
                className={`rounded-md border px-2 py-1 ${device === d ? 'border-gold text-gold' : 'border-line text-dim'}`}
              >
                {d === 'desktop' ? 'Ordinateur' : 'Téléphone'}
              </button>
            ))}
          </div>
        </div>
        {preview && preview.message.embeds.length > 0 ? (
          <DiscordEmbedPreview
            message={preview.message}
            botName="El Zobbot"
            banner={delivery === 'anonymous' ? null : workshop.banner}
            thumbnail={delivery === 'anonymous' ? null : workshop.thumbnail}
            device={device}
          />
        ) : (
          <Loading label="Construction de l’aperçu…" />
        )}
        {preview?.issues.map((i, k) => (
          <p
            key={k}
            className={`rounded-md border px-3 py-2 text-sm ${i.level === 'error' ? 'border-crimson/40 text-signal' : 'border-gold/40 text-gold'}`}
          >
            {i.message}
          </p>
        ))}
        <p className="text-xs text-dim">
          Aperçu construit par les vrais constructeurs du bot avec des valeurs fictives, sans mention et sans rien envoyer. Bannière et
          vignette n’apparaissent sur Discord que si l’adresse publique du site est en https.
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------ Historique

function History({ detail, overview }: { detail: Detail; overview: Overview }) {
  const STATUS = { PENDING: 'En attente', SENT: 'Envoyée', SKIPPED: 'Ignorée', FAILED: 'Échec' } as const;
  return (
    <div className="space-y-3">
      <p className="text-sm text-dim">
        Échecs consécutifs :{' '}
        <strong className={detail.smart.consecutiveFailures ? 'text-signal' : ''}>{detail.smart.consecutiveFailures}</strong> sur{' '}
        {overview.autoStopAfter} (au-delà, arrêt automatique). Un envoi réussi remet le compteur à zéro.
      </p>
      <ul className="space-y-2" aria-label="Historique détaillé">
        {detail.runs.map((r) => (
          <li key={r.id} className="space-y-0.5 rounded-md border border-line px-3 py-2 text-sm">
            <p className="flex flex-wrap items-center gap-x-3">
              <span className={r.status === 'FAILED' ? 'text-signal' : r.status === 'SENT' ? 'text-ok' : 'text-dim'}>
                {STATUS[r.status]}
              </span>
              <span className="text-dim">{r.kind === 'MANUAL' ? 'Manuelle' : r.kind === 'TEST' ? 'Test' : 'Planifiée'}</span>
              <span className="ml-auto text-xs tabular-nums text-dim">{formatDate(r.sentAt ?? r.scheduledFor)}</span>
            </p>
            {r.error && (
              <p className="text-xs">
                <span className="text-signal">{r.error.label}.</span>{' '}
                <span className="text-dim">{overview.errorAdvice[r.error.code] ?? ''}</span>
              </p>
            )}
            {r.detail && <p className="text-xs text-dim">{r.detail}</p>}
            {r.attempts > 1 && <p className="text-xs text-dim">{r.attempts} tentatives</p>}
          </li>
        ))}
        {detail.runs.length === 0 && <li className="text-sm text-dim">Aucune exécution enregistrée.</li>}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------ Transfert

function Transfer({
  detail,
  overview,
  automation,
  can,
  busy,
  archived,
  onAct,
  onOpen,
}: {
  detail: Detail;
  overview: Overview;
  automation: string;
  can: boolean;
  busy: boolean;
  archived: boolean;
  onAct: (json: Record<string, unknown>, okText: string) => void;
  onOpen: (key: string) => void;
}) {
  const [text, setText] = useState('');
  const [target, setTarget] = useState('');
  const fb = useFeedback();
  const others = overview.rows.filter((r) => r.key !== automation);
  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Exporter</h3>
        <p className="text-sm text-dim">
          Le fichier contient les réglages, les conditions et l’atelier. Il ne contient <strong>aucun secret</strong> : ni salon, ni rôle,
          ni identifiant, ni jeton.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => download(`automatisation-${automation}.json`, detail.export)}>
            Télécharger le fichier
          </button>
          <button
            type="button"
            className="btn-quiet"
            onClick={() => void navigator.clipboard.writeText(JSON.stringify(detail.export, null, 2)).then(() => fb.success('Copié.'))}
          >
            Copier
          </button>
        </div>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Importer</h3>
        <p className="text-sm text-dim">L’import ne choisit jamais de salon et n’active jamais l’automatisation.</p>
        <textarea
          className="input min-h-28 w-full font-mono text-xs"
          aria-label="Contenu à importer"
          placeholder="Collez ici un fichier exporté"
          value={text}
          disabled={!can}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="button"
          className="btn"
          disabled={!can || busy || !text.trim()}
          onClick={() => {
            try {
              onAct({ action: 'import', data: JSON.parse(text) as unknown }, 'Configuration importée (non activée).');
            } catch {
              fb.error('Ce texte n’est pas un fichier JSON valide.');
            }
          }}
        >
          Importer
        </button>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Dupliquer la présentation vers une autre automatisation</h3>
        <p className="text-sm text-dim">
          Copie le message, l’atelier, les conditions et les heures silencieuses ; jamais la programmation, le salon, les rôles ni l’état.
        </p>
        <div className="flex flex-wrap gap-2">
          <select
            className="input"
            aria-label="Automatisation cible"
            value={target}
            disabled={!can}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Choisir…</option>
            {others.map((r) => (
              <option key={r.key} value={r.key}>
                {r.displayName ?? r.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            disabled={!can || busy || !target}
            onClick={() => {
              onAct({ action: 'duplicate', to: target }, 'Présentation dupliquée.');
              onOpen(target);
            }}
          >
            Dupliquer et ouvrir
          </button>
        </div>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Archivage</h3>
        <p className="text-sm text-dim">
          Archiver désactive l’automatisation et garde son historique. Restaurer ne la réactive pas : vous décidez ensuite.
        </p>
        <button
          type="button"
          className="btn"
          disabled={!can || busy}
          onClick={() =>
            onAct(
              { action: archived ? 'restore' : 'archive' },
              archived ? 'Automatisation restaurée (désactivée).' : 'Automatisation archivée.',
            )
          }
        >
          {archived ? 'Restaurer' : 'Archiver'}
        </button>
      </section>
    </div>
  );
}
