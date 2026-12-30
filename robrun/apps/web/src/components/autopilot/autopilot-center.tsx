'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InstallPlan, AutomationStep, SlotStep, PlanCustomization } from '@robrun/core/src/autopilot/plan';
import { api } from '@/lib/client-api';
import { Icon } from '../icons';
import { DiscordEmbedPreview } from '../discord-embed-preview';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { GameIcon } from '../ui/game-icon';
import { AUTOPILOT_ICON } from '@/lib/premium-art';
import { AutopilotGlance, AutopilotJourney } from './autopilot-journey';
import { defaultWaves, GoLiveChecklist, OperationsReportPanel, RealRecipe, WavePicker } from './autopilot-golive';
import type { WaveSummary } from '@robrun/core/src/autopilot/waves';

/**
 * SMART AUTOPILOT : tableau de bord, plan d'installation personnalisé, aperçu des messages, application, sauvegardes et journal des
 * décisions. Aucune règle ici : tout est calculé et revérifié par le cœur (`@robrun/core`, types importés SANS code serveur).
 */
const BASE = '/api/admin/autopilot';
type Mode = 'ESSENTIAL' | 'BALANCED' | 'COMPLETE';
type Autonomy = 'MONITOR' | 'ASSIST' | 'CONTROLLED';
type AutoKind = 'rebind' | 'disable';

interface Row {
  key: string;
  label: string;
  group: string;
  slot: string | null;
  state: string;
  enabled: boolean;
  channelId: string | null;
  next: string | null;
  failures: number;
  autoStopped: boolean;
}
interface Finding {
  id: string;
  code: string;
  severity: 'critical' | 'warning' | 'info';
  automationKey: string | null;
  message: string;
  fix: AutoKind | null;
  status: 'OPEN' | 'PREPARED' | 'APPLIED' | 'DISMISSED' | 'RESOLVED';
  prepared: boolean;
  occurrences: number;
  lastSeenAt: string;
}
interface Dash {
  settings: {
    mode: Mode;
    autonomy: Autonomy;
    suspended: boolean;
    lastAnalysisAt: string | null;
    lastAppliedAt: string | null;
    emergencyStop: boolean;
    emergencyAt: string | null;
    watchEnabled: boolean;
    watchIntervalMin: number;
    maxAutoPerHour: number;
    maxAutoPerDay: number;
    autoKinds: AutoKind[];
    lastWatchAt: string | null;
  };
  findings: Finding[];
  autoKindLabels: Record<AutoKind, string>;
  rows: Row[];
  decisions: { id: string; kind: string; summary: string; auto: boolean; actor: string; at: string }[];
  snapshots: { id: string; label: string; kind: string; at: string }[];
  bot: { state: string; reason: string | null; lastHeartbeatAt: string | null };
  totals: { active: number; inactive: number; attention: number };
  autonomy: Record<Autonomy, { label: string; help: string }>;
}
interface Issue {
  code: string;
  severity: 'critical' | 'warning' | 'info';
  automationKey?: string;
  message: string;
  fix?: string;
}
interface Analysis {
  plan: InstallPlan;
  writeEnabled: boolean;
  waves?: WaveSummary[];
}
interface ApplyReport {
  createdCategories: { name: string }[];
  channels: { name: string; action: string; ok: boolean; message: string }[];
  automations: { key?: string; label?: string; ok?: boolean; message: string }[];
  skipped: string[];
}

const NO_CUSTOM: PlanCustomization = { exclude: [], include: [], rename: {}, bind: {}, group: {}, params: {} };
const newKey = () => `k${crypto.randomUUID().replace(/-/g, '')}`.slice(0, 40);
const dateFr = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso)) : '—';
const MODE_ORDER: Mode[] = ['ESSENTIAL', 'BALANCED', 'COMPLETE'];
const MODE_TEXT: Record<Mode, { label: string; help: string }> = {
  ESSENTIAL: { label: 'Essentiel', help: 'Seulement les notifications importantes. Peu de salons, aucun bruit.' },
  BALANCED: { label: 'Équilibré', help: 'Recommandé pour le clan : l’utile sans saturer les salons.' },
  COMPLETE: { label: 'Complet', help: 'Toutes les fonctions utiles compatibles avec votre serveur.' },
};
const STATE_TEXT: Record<AutomationStep['state'], { mark: string; label: string }> = {
  ready: { mark: '●', label: 'Prête' },
  already: { mark: '✓', label: 'Déjà configurée' },
  blocked: { mark: '▲', label: 'Bloquée' },
  decision: { mark: '?', label: 'Votre décision' },
  excluded: { mark: '○', label: 'Hors de ce mode' },
};
const ACTION_TEXT: Record<SlotStep['action'], string> = {
  reuse: 'Salon existant réutilisé',
  create: 'Salon à créer',
  blocked: 'Bloqué',
  optional: 'Facultatif',
  unused: 'Inutile',
};
const CATEGORY_TITLE: Record<string, string> = {
  info: 'INFORMATIONS',
  operations: 'OPÉRATIONS',
  progression: 'PROGRESSION',
  communaute: 'COMMUNAUTÉ',
  gestion: 'GESTION DU CLAN',
  technique: 'TECHNIQUE — ACCÈS RESTREINT',
};

export function AutopilotCenter({ csrf, canManage, canAdvanced }: { csrf: string; canManage: boolean; canAdvanced: boolean }) {
  const [dash, setDash] = useState<Dash | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [mode, setMode] = useState<Mode>('BALANCED');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [optional, setOptional] = useState<string[]>([]);
  const [custom, setCustom] = useState<PlanCustomization>(NO_CUSTOM);
  const [activate, setActivate] = useState(true);
  const [report, setReport] = useState<ApplyReport | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const [validatedHash, setValidatedHash] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [waves, setWaves] = useState<string[] | null>(null);
  const [reportVerdict, setReportVerdict] = useState<'ok' | 'attention' | 'probleme' | null>(null);

  const loadDash = useCallback(async () => {
    const r = await api<Dash>(`${BASE}/dashboard`, csrf);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setError(null);
    setDash(r.data);
    setMode(r.data.settings.mode);
    const i = await api<{ issues: Issue[] }>(`${BASE}/issues`, csrf);
    if (i.ok) setIssues(i.data.issues);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement au montage
    void loadDash();
  }, [loadDash]);

  async function run<T>(name: string, fn: () => Promise<{ ok: true; data: T } | { ok: false; message: string }>, done: (d: T) => void) {
    setBusy(name);
    setNotice(null);
    const r = await fn();
    setBusy(null);
    if (!r.ok) setNotice({ tone: 'warn', text: r.message });
    else done(r.data);
  }

  const analyze = (m: Mode = mode, opt: string[] = optional, c: PlanCustomization = custom) =>
    run(
      'analyse',
      () => api<Analysis>(`${BASE}/analyze`, csrf, { method: 'POST', json: { mode: m, optionalSlots: opt, custom: c } }),
      (d) => {
        setAnalysis(d);
        setWaves((prev) => (prev !== null && d.waves?.length ? prev : defaultWaves(d.waves)));
        setReport(null);
        setNotice({ tone: 'ok', text: 'Analyse terminée : rien n’a été modifié sur Discord.' });
        void loadDash();
      },
    );

  const apply = () => {
    if (!analysis) return;
    return run(
      'installation',
      () =>
        api<{ report: ApplyReport }>(`${BASE}/apply`, csrf, {
          method: 'POST',
          json: {
            mode,
            optionalSlots: optional,
            custom,
            activate,
            ...(activate && waves ? { waves } : {}),
            planHash: analysis.plan.hash,
            idempotencyKey: newKey(),
          },
        }),
      (d) => {
        setReport(d.report);
        setAnalysis(null);
        setNotice({ tone: 'ok', text: 'Installation appliquée. Une sauvegarde de la configuration précédente a été conservée.' });
        void loadDash();
      },
    );
  };

  const post = (name: string, path: string, json: unknown, okText: string, after?: () => void) =>
    run(
      name,
      () => api<Record<string, unknown>>(`${BASE}/${path}`, csrf, { method: 'POST', json }),
      () => {
        setNotice({ tone: 'ok', text: okText });
        after?.();
        void loadDash();
      },
    );

  const selectedStep = useMemo(() => analysis?.plan.automations.find((step) => step.key === selected) ?? null, [analysis, selected]);

  if (error && !dash) return <ErrorBox message={error} onRetry={() => void loadDash()} />;
  if (!dash) return <Loading />;
  const s = dash.settings;
  const journeyInput = {
    botConnected: dash.bot.state === 'connected',
    openIssues: issues.filter((i) => i.severity !== 'info').length,
    analysed: analysis !== null,
    everAnalysed: s.lastAnalysisAt !== null,
    automationsInPlan: analysis?.plan.automations.length ?? 0,
    planValidated: analysis !== null && validatedHash === analysis.plan.hash,
    installed: report !== null || s.lastAppliedAt !== null,
    suspended: s.suspended,
    watchEnabled: s.watchEnabled,
    verified,
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div role="status" className={`card p-3 text-sm ${notice.tone === 'ok' ? 'text-ok' : 'text-gold'}`}>
          {notice.text}
        </div>
      )}

      <AutopilotGlance input={journeyInput} />

      <AutopilotJourney
        input={journeyInput}
        canManage={canManage}
        busy={busy !== null}
        planValidated={analysis !== null && validatedHash === analysis.plan.hash}
        onAnalyze={() => void analyze()}
        onValidate={(v) => setValidatedHash(v && analysis ? analysis.plan.hash : null)}
        onApply={() => void apply()}
        onVerify={() =>
          void post('contrôle', 'check', {}, 'Contrôle effectué et journalisé.', () => {
            setVerified(true);
          })
        }
        onWatch={() => void post('réglage', 'settings', { watchEnabled: true }, 'Surveillance activée.')}
      />

      <section aria-labelledby="ap-state" className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <h2 id="ap-state" className="sr-only">
          État général
        </h2>
        <StatusCard label="Automatisations actives" value={dash.totals.active} hint={`${dash.totals.inactive} inactive(s)`} tone="ok" />
        <StatusCard
          label="À surveiller"
          value={dash.totals.attention + issues.filter((i) => i.severity !== 'info').length}
          hint={issues.length ? `${issues.length} constat(s)` : 'Aucun problème détecté'}
          tone={issues.some((i) => i.severity === 'critical') ? 'bad' : dash.totals.attention ? 'warn' : 'ok'}
        />
        <StatusCard
          label="Bot El Zobbot"
          value={dash.bot.state === 'connected' ? 'Connecté' : dash.bot.state === 'disconnected' ? 'Hors ligne' : 'Inconnu'}
          hint={dash.bot.lastHeartbeatAt ? `Signal : ${dateFr(dash.bot.lastHeartbeatAt)}` : (dash.bot.reason ?? 'Aucun signal reçu')}
          tone={dash.bot.state === 'connected' ? 'ok' : 'warn'}
        />
        <StatusCard
          label="Dernière installation"
          value={s.lastAppliedAt ? dateFr(s.lastAppliedAt) : 'Jamais'}
          hint={s.suspended ? 'Automatisations SUSPENDUES' : `Analyse : ${dateFr(s.lastAnalysisAt)}`}
          tone={s.suspended ? 'warn' : 'ok'}
        />
      </section>

      <OperationsReportPanel csrf={csrf} onLoaded={setReportVerdict} />

      <GoLiveChecklist
        auto={{
          botConnected: dash.bot.state === 'connected',
          analysed: s.lastAnalysisAt !== null,
          installed: s.lastAppliedAt !== null,
          watchEnabled: s.watchEnabled,
          noPermissionIssue: !issues.some((i) =>
            ['bot_cannot_post', 'audience_not_allowed', 'roles_required_missing', 'channel_missing'].includes(i.code),
          ),
          reportVerdict,
        }}
      />

      <RealRecipe />

      <section aria-labelledby="ap-actions" className="card p-4">
        <h2 id="ap-actions" className="font-display text-lg font-medium">
          Actions
        </h2>
        <p className="mt-0.5 text-sm text-dim">Rien n’est écrit sur Discord avant votre validation de l’aperçu complet.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" disabled={busy !== null} onClick={() => void analyze()}>
            <Icon name="search" className="size-4" /> Analyser mon serveur
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => void analyze()}>
            <Icon name="cog" className="size-4" /> Configurer les automatisations
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => void analyze()}>
            <Icon name="plus" className="size-4" /> Créer les salons manquants
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => void analyze()}>
            <Icon name="eye" className="size-4" /> Simuler l’installation complète
          </button>
          <button className="btn btn-primary" disabled={busy !== null || !canManage || !analysis} onClick={() => void apply()}>
            <Icon name="check" className="size-4" /> Appliquer le plan sélectionné
          </button>
          <button
            className="btn"
            disabled={busy !== null || !canManage}
            onClick={() => void post('réparation', 'repair', {}, 'Associations vérifiées et réparées quand c’était possible.')}
          >
            <Icon name="refresh" className="size-4" /> Réparer les associations manquantes
          </button>
          <button
            className="btn"
            disabled={busy !== null || !canManage}
            onClick={() => document.getElementById('ap-snapshots')?.scrollIntoView({ behavior: 'smooth' })}
          >
            <Icon name="history" className="size-4" /> Restaurer une configuration précédente
          </button>
          <button className="btn" disabled={busy !== null || !canManage} onClick={() => setConfirmSuspend(true)}>
            <Icon name="lock" className="size-4" /> Suspendre toutes les automatisations
          </button>
        </div>
        {!canManage && (
          <p className="mt-2 text-sm text-dim">Votre rôle permet de consulter, pas d’appliquer (droits « automation.manage »).</p>
        )}
        {confirmSuspend && (
          <div role="alertdialog" aria-label="Confirmer la suspension" className="mt-3 rounded-lg border border-line p-3 text-sm">
            <p>
              Toutes les automatisations seront désactivées. Une sauvegarde est créée d’abord : vous pourrez tout rétablir depuis «
              Configurations précédentes ».
            </p>
            <div className="mt-2 flex gap-2">
              <button
                className="btn btn-primary"
                disabled={busy !== null}
                onClick={() => {
                  setConfirmSuspend(false);
                  void post('suspension', 'suspend', { confirm: true }, 'Toutes les automatisations sont suspendues.');
                }}
              >
                Suspendre
              </button>
              <button className="btn" onClick={() => setConfirmSuspend(false)}>
                Annuler
              </button>
            </div>
          </div>
        )}
        {busy && (
          <p role="status" className="mt-3 text-sm text-dim">
            <span className="inline-block animate-pulse">●</span> Opération en cours ({busy})…
          </p>
        )}
      </section>

      <section aria-labelledby="ap-mode" className="card p-4">
        <h2 id="ap-mode" className="font-display text-lg font-medium">
          Mode d’installation
        </h2>
        <div role="radiogroup" aria-labelledby="ap-mode" className="mt-3 grid gap-3 md:grid-cols-3">
          {MODE_ORDER.map((m) => (
            <label key={m} className={`tile cursor-pointer p-3 ${mode === m ? 'outline outline-2 outline-fg/70' : ''}`}>
              <input
                type="radio"
                name="ap-mode"
                className="sr-only"
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  setAnalysis(null);
                  if (canManage) void api(`${BASE}/settings`, csrf, { method: 'POST', json: { mode: m } });
                }}
              />
              <span className="font-medium">
                {mode === m ? '● ' : '○ '}
                {MODE_TEXT[m].label}
                {m === 'BALANCED' && <span className="chip ml-2">Recommandé</span>}
              </span>
              <span className="mt-1 block text-sm text-dim">{MODE_TEXT[m].help}</span>
            </label>
          ))}
        </div>
        <h3 className="mt-5 font-medium">Autonomie du bot</h3>
        <p className="text-sm text-dim">
          Trois niveaux. Le bot surveille en permanence ; il ne supprime jamais un salon et ne touche jamais aux droits sensibles.
        </p>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          {(Object.keys(dash.autonomy) as Autonomy[]).map((level) => (
            <label key={level} className={`tile cursor-pointer p-3 ${s.autonomy === level ? 'outline outline-2 outline-fg/70' : ''}`}>
              <input
                type="radio"
                name="ap-autonomy"
                className="sr-only"
                disabled={!canManage}
                checked={s.autonomy === level}
                onChange={() => void post('réglage', 'settings', { autonomy: level }, 'Niveau d’autonomie enregistré.')}
              />
              <span className="flex items-center gap-2 font-medium">
                <GameIcon id={AUTOPILOT_ICON[level]} size={32} />
                <span>
                  {s.autonomy === level ? '● ' : '○ '}
                  {dash.autonomy[level].label}
                </span>
              </span>
              <span className="mt-1 block text-sm text-dim">{dash.autonomy[level].help}</span>
            </label>
          ))}
        </div>
        {s.autonomy === 'CONTROLLED' && (
          <fieldset className="tile mt-3 p-3" disabled={!canManage}>
            <legend className="px-1 text-sm font-medium">Corrections que le bot a le droit d’appliquer seul</legend>
            {(Object.keys(dash.autoKindLabels) as AutoKind[]).map((kind) => (
              <label key={kind} className="mt-1 flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={s.autoKinds.includes(kind)}
                  onChange={(e) =>
                    void post(
                      'réglage',
                      'settings',
                      { autoKinds: e.target.checked ? [...s.autoKinds, kind] : s.autoKinds.filter((k) => k !== kind) },
                      'Corrections autorisées enregistrées.',
                    )
                  }
                />
                {dash.autoKindLabels[kind]}
              </label>
            ))}
            {s.autoKinds.length === 0 && <p className="mt-1 text-sm text-dim">Aucune case cochée : le bot prépare mais n’applique rien.</p>}
          </fieldset>
        )}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <fieldset className="tile p-3" disabled={!canManage}>
            <legend className="px-1 text-sm font-medium">Limites d’exécution</legend>
            <label className="mt-1 flex items-center justify-between gap-2 text-sm">
              Corrections automatiques par heure
              <input
                type="number"
                min={0}
                max={20}
                className="input w-20"
                defaultValue={s.maxAutoPerHour}
                onBlur={(e) => void post('réglage', 'settings', { maxAutoPerHour: Number(e.target.value) }, 'Plafond horaire enregistré.')}
              />
            </label>
            <label className="mt-1 flex items-center justify-between gap-2 text-sm">
              Corrections automatiques par jour
              <input
                type="number"
                min={0}
                max={100}
                className="input w-20"
                defaultValue={s.maxAutoPerDay}
                onBlur={(e) => void post('réglage', 'settings', { maxAutoPerDay: Number(e.target.value) }, 'Plafond quotidien enregistré.')}
              />
            </label>
            <label className="mt-1 flex items-center justify-between gap-2 text-sm">
              Surveillance toutes les (minutes)
              <input
                type="number"
                min={5}
                max={240}
                className="input w-20"
                defaultValue={s.watchIntervalMin}
                onBlur={(e) => void post('réglage', 'settings', { watchIntervalMin: Number(e.target.value) }, 'Fréquence enregistrée.')}
              />
            </label>
            <label className="mt-1 flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={s.watchEnabled}
                onChange={(e) =>
                  void post(
                    'réglage',
                    'settings',
                    { watchEnabled: e.target.checked },
                    e.target.checked ? 'Surveillance activée.' : 'Surveillance désactivée.',
                  )
                }
              />
              Surveillance permanente par le bot
            </label>
            <p className="mt-1 text-xs text-dim">
              Dernier passage du bot : {s.lastWatchAt ? new Date(s.lastWatchAt).toLocaleString('fr-FR') : 'jamais'}
            </p>
          </fieldset>
          <div className={`tile p-3 ${s.emergencyStop ? 'outline outline-2 outline-signal' : ''}`}>
            <p className="flex items-center gap-2 text-sm font-medium">
              <GameIcon id={AUTOPILOT_ICON.emergency} size={28} />
              Interrupteur d’urgence
            </p>
            <p className="mt-1 text-sm text-dim">
              {s.emergencyStop
                ? 'ACTIVÉ : le bot continue de constater mais ne prépare ni n’applique plus rien.'
                : 'Arrête immédiatement toute action automatique (la détection continue). Réversible.'}
            </p>
            <button
              className={s.emergencyStop ? 'btn mt-2' : 'btn-danger mt-2'}
              disabled={busy !== null || !canManage}
              onClick={() =>
                void post(
                  'urgence',
                  'settings',
                  { emergencyStop: !s.emergencyStop },
                  s.emergencyStop ? 'Interrupteur d’urgence levé.' : 'Interrupteur d’urgence activé : plus aucune action automatique.',
                )
              }
            >
              {s.emergencyStop ? 'Lever l’interrupteur d’urgence' : 'Arrêt d’urgence'}
            </button>
          </div>
        </div>
      </section>

      {analysis && (
        <PlanView
          analysis={analysis}
          optional={optional}
          onOptional={(next) => {
            setOptional(next);
            void analyze(mode, next);
          }}
          activate={activate}
          onActivate={setActivate}
          waves={waves}
          onWaves={setWaves}
          canManage={canManage}
          canAdvanced={canAdvanced}
          busy={busy !== null}
          onApply={() => void apply()}
          onSelect={setSelected}
          selected={selectedStep}
          custom={custom}
          onCustom={(next) => {
            setCustom(next);
            void analyze(mode, optional, next);
          }}
          onReset={() => {
            setCustom(NO_CUSTOM);
            void analyze(mode, optional, NO_CUSTOM);
          }}
        />
      )}

      {report && (
        <section aria-labelledby="ap-report" className="card p-4" role="status">
          <h2 id="ap-report" className="font-display text-lg font-medium">
            <span className="mr-2 inline-block animate-[pulse_1.2s_ease-out_1]" aria-hidden="true">
              ✓
            </span>
            Installation terminée
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {report.createdCategories.map((c) => (
              <li key={c.name}>Catégorie créée : {c.name}</li>
            ))}
            {report.channels.map((c) => (
              <li key={`${c.name}-${c.action}`} className={c.ok ? '' : 'text-gold'}>
                {c.ok ? '✓' : '▲'} #{c.name} — {c.message}
              </li>
            ))}
            {report.automations.map((r, i) => (
              <li key={`${r.key ?? i}`} className={r.ok === false ? 'text-gold' : ''}>
                {r.ok === false ? '▲' : '✓'} {r.label ?? r.key} — {r.message}
              </li>
            ))}
            {report.skipped.map((t) => (
              <li key={t} className="text-gold">
                ▲ {t}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="ap-issues" className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ap-issues" className="font-display text-lg font-medium">
            Problèmes détectés et recommandations
          </h2>
          <button
            className="btn"
            disabled={busy !== null || !canManage}
            onClick={() => void post('contrôle', 'check', {}, 'Contrôle effectué et journalisé.')}
          >
            <Icon name="refresh" className="size-4" /> Contrôler maintenant
          </button>
        </div>
        {dash.findings.length > 0 && (
          <ul className="mt-3 space-y-2" aria-label="Constats du bot à traiter">
            {dash.findings.map((f) => (
              <li key={f.id} className="tile p-3 text-sm">
                <span className={f.severity === 'critical' ? 'text-signal' : f.severity === 'warning' ? 'text-gold' : 'text-dim'}>
                  {f.severity === 'critical' ? '● Critique' : f.severity === 'warning' ? '◐ Attention' : '○ Info'}
                </span>{' '}
                — {f.message}
                <span className="block text-xs text-dim">
                  Vu {f.occurrences} fois, dernier passage {new Date(f.lastSeenAt).toLocaleString('fr-FR')}
                  {f.prepared && f.fix ? ` — correction préparée par le bot : ${dash.autoKindLabels[f.fix]}` : ''}
                </span>
                {canManage && (
                  <span className="mt-2 flex flex-wrap gap-2">
                    {f.prepared && (
                      <button
                        className="btn"
                        disabled={busy !== null || s.emergencyStop}
                        onClick={() => void post('correction', 'findings/apply', { id: f.id }, 'Correction appliquée.')}
                      >
                        Valider la correction
                      </button>
                    )}
                    <button
                      className="btn-quiet"
                      disabled={busy !== null}
                      onClick={() => void post('constat', 'findings/dismiss', { id: f.id }, 'Constat écarté.')}
                    >
                      Écarter
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {issues.length === 0 ? (
          <p className="mt-2 text-sm text-dim">Aucun problème détecté sur les automatisations configurées.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {issues.map((i, n) => (
              <li key={`${i.code}-${i.automationKey ?? n}`} className="tile p-3 text-sm">
                <span className={i.severity === 'critical' ? 'text-signal' : i.severity === 'warning' ? 'text-gold' : 'text-dim'}>
                  {i.severity === 'critical' ? '● Critique' : i.severity === 'warning' ? '◐ Attention' : '○ Info'}
                </span>{' '}
                — {i.message}
                {i.fix && <span className="mt-1 block text-dim">Correction proposée : {i.fix}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ap-rows" className="card p-4">
        <h2 id="ap-rows" className="font-display text-lg font-medium">
          Automatisations ({dash.rows.length})
        </h2>
        <div className="mt-3 overflow-x-auto" role="region" aria-label="Tableau des automatisations (défilement horizontal)" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">État, salon associé et prochaine publication de chaque automatisation</caption>
            <thead className="text-dim">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Automatisation
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  État
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Salon
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Prochaine
                </th>
              </tr>
            </thead>
            <tbody>
              {dash.rows.map((r) => (
                <tr key={r.key} className="border-t border-line">
                  <th scope="row" className="py-2 pr-3 font-normal">
                    {r.label}
                  </th>
                  <td className="py-2 pr-3">
                    {r.autoStopped ? '▲ Arrêtée (échecs)' : r.enabled ? '● Active' : '○ Inactive'}
                    {r.failures > 0 && <span className="text-gold"> · {r.failures} échec(s)</span>}
                  </td>
                  <td className="py-2 pr-3 text-dim">{r.channelId ? 'Associé' : 'Aucun salon'}</td>
                  <td className="py-2 pr-3 text-dim">{r.next ? dateFr(r.next) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="ap-snapshots" aria-labelledby="ap-snap-h" className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ap-snap-h" className="font-display text-lg font-medium">
            Configurations précédentes
          </h2>
          <button
            className="btn"
            disabled={busy !== null || !canManage}
            onClick={() =>
              void post(
                'sauvegarde',
                'snapshot/create',
                { label: `Sauvegarde manuelle du ${dateFr(new Date().toISOString())}` },
                'Sauvegarde créée.',
              )
            }
          >
            Sauvegarder maintenant
          </button>
        </div>
        {dash.snapshots.length === 0 ? (
          <Empty>Aucune sauvegarde : la première est créée automatiquement avant toute installation.</Empty>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {dash.snapshots.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {x.label} <span className="text-dim">· {dateFr(x.at)}</span>
                </span>
                <button
                  className="btn"
                  disabled={busy !== null || !canManage}
                  onClick={() =>
                    void post(
                      'restauration',
                      'snapshot/restore',
                      { snapshotId: x.id, confirm: true },
                      'Configuration restaurée (rien n’est activé si la confidentialité du salon n’est plus conforme).',
                    )
                  }
                >
                  Restaurer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ap-journal" className="card p-4">
        <h2 id="ap-journal" className="font-display text-lg font-medium">
          Journal des décisions
        </h2>
        {dash.decisions.length === 0 ? (
          <p className="mt-2 text-sm text-dim">Aucune décision enregistrée pour l’instant.</p>
        ) : (
          <ul className="mt-3 space-y-1 text-sm">
            {dash.decisions.map((d) => (
              <li key={d.id}>
                <span className="text-dim">{dateFr(d.at)}</span> · {d.auto ? 'Autopilot' : d.actor} — {d.summary}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatusCard({ label, value, hint, tone }: { label: string; value: string | number; hint: string; tone: 'ok' | 'warn' | 'bad' }) {
  const mark = tone === 'ok' ? '●' : tone === 'warn' ? '◐' : '▲';
  return (
    <div className="tile p-3 sm:p-4">
      <p className="text-xs text-dim sm:text-sm">{label}</p>
      <p className="stat-num mt-1 text-xl sm:text-2xl">
        <span aria-hidden="true" className={`mr-2 text-base ${tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-gold' : 'text-signal'}`}>
          {mark}
        </span>
        {value}
      </p>
      <p className="mt-1 text-xs text-dim sm:text-sm">{hint}</p>
    </div>
  );
}

function PlanView({
  analysis,
  optional,
  onOptional,
  activate,
  onActivate,
  waves,
  onWaves,
  canManage,
  canAdvanced,
  busy,
  onApply,
  onSelect,
  selected,
  custom,
  onCustom,
  onReset,
}: {
  analysis: Analysis;
  optional: string[];
  onOptional: (v: string[]) => void;
  activate: boolean;
  onActivate: (v: boolean) => void;
  waves: string[] | null;
  onWaves: (v: string[] | null) => void;
  canManage: boolean;
  canAdvanced: boolean;
  busy: boolean;
  onApply: () => void;
  onSelect: (k: string | null) => void;
  selected: AutomationStep | null;
  custom: PlanCustomization;
  onCustom: (c: PlanCustomization) => void;
  onReset: () => void;
}) {
  const { plan } = analysis;
  const customised =
    custom.exclude.length +
      custom.include.length +
      Object.keys(custom.rename).length +
      Object.keys(custom.bind).length +
      Object.keys(custom.group).length +
      Object.keys(custom.params).length >
    0;
  const t = plan.totals;
  const total = Math.max(1, t.ready + t.already + t.blocked + t.decision);
  const done = t.ready + t.already;
  return (
    <section aria-labelledby="ap-plan" className="card space-y-5 p-4">
      <div>
        <h2 id="ap-plan" className="font-display text-lg font-medium">
          Plan d’installation personnalisé
        </h2>
        <p className="mt-0.5 text-sm text-dim">
          Aperçu complet : rien n’est créé tant que vous n’avez pas cliqué sur « Appliquer ». Les salons existants ne sont jamais modifiés
          ni supprimés.
        </p>
        <div className="mt-3" role="img" aria-label={`${done} automatisations sur ${total} prêtes ou déjà configurées`}>
          <div className="h-2 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-ok transition-[width]" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
          <p className="mt-1 text-sm text-dim">
            {done} / {total} prêtes · {t.createChannels} salon(s) et {t.createCategories} catégorie(s) à créer · {t.reused} salon(s)
            réutilisé(s) · {t.blocked} bloquée(s) · {t.decision} à décider
          </p>
        </div>
        {!analysis.writeEnabled && (
          <p className="mt-2 rounded-lg border border-line p-2 text-sm text-gold">
            ▲ L’interrupteur d’écriture du SERVER MANAGER est fermé : l’installation ne pourra pas créer de salons tant qu’il n’est pas
            activé (page Serveur Discord → Réglages).
          </p>
        )}
      </div>

      <VolumePanel plan={plan} customised={customised} onReset={onReset} busy={busy} />

      {plan.ignored.length > 0 && (
        <div role="status">
          <h3 className="font-medium">Choix ignorés</h3>
          <ul className="mt-1 list-disc pl-5 text-sm text-gold">
            {plan.ignored.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {plan.analysis.contradictions.length > 0 && (
        <div>
          <h3 className="font-medium">Contradictions détectées</h3>
          <ul className="mt-1 list-disc pl-5 text-sm text-gold">
            {plan.analysis.contradictions.map((c) => (
              <li key={c.code + c.automations.join()}>{c.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-4">
        {plan.categories.map((cat) => {
          const slots = plan.slots.filter((s) => s.category === cat.id && s.action !== 'unused');
          if (slots.length === 0) return null;
          return (
            <div key={cat.id}>
              <h3 className="font-display font-medium">
                {CATEGORY_TITLE[cat.id] ?? cat.name}{' '}
                <span className="text-sm font-normal text-dim">{cat.reuseId ? '· catégorie existante' : '· à créer'}</span>
              </h3>
              <ul className="mt-2 grid gap-2 md:grid-cols-2">
                {slots.map((s) => (
                  <li key={s.slot} className="tile p-3 text-sm">
                    <p className="font-medium">
                      {s.access === 'perms' ? '🔒 ' : '# '}
                      {s.name} <span className="chip ml-1">{ACTION_TEXT[s.action]}</span>
                    </p>
                    {s.automations.length > 0 && <p className="mt-1 text-dim">{s.automations.length} automatisation(s)</p>}
                    {s.reasons.map((r) => (
                      <p key={r} className="mt-1 text-dim">
                        {r}
                      </p>
                    ))}
                    {s.rejected.map((r) => (
                      <p key={r.id} className="mt-1 text-gold">
                        ▲ #{r.name} écarté : {r.why}
                      </p>
                    ))}
                    {(s.action === 'create' || s.action === 'reuse' || s.action === 'blocked') && (
                      <SlotControls step={s} channels={plan.analysis.channels} custom={custom} onCustom={onCustom} disabled={busy} />
                    )}
                    {s.action === 'optional' && (
                      <label className="mt-2 flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={optional.includes(s.slot)}
                          onChange={(e) => onOptional(e.target.checked ? [...optional, s.slot] : optional.filter((x) => x !== s.slot))}
                        />
                        Créer ce salon (aucune automatisation ne l’alimente)
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <div>
        <h3 className="font-medium">Automatisations</h3>
        <ul className="mt-2 divide-y divide-line">
          {plan.automations
            .filter((step) => step.state !== 'decision')
            .map((step) => (
              <li key={step.key} className="py-2 text-sm">
                <label className="mb-1 flex items-center gap-2 text-dim">
                  <input
                    type="checkbox"
                    checked={step.state !== 'excluded'}
                    disabled={busy}
                    onChange={(e) => onCustom(toggleAutomation(custom, step, e.target.checked))}
                  />
                  Inclure dans le plan
                </label>
                <button
                  className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  onClick={() => onSelect(selected?.key === step.key ? null : step.key)}
                  aria-expanded={selected?.key === step.key}
                >
                  <span>
                    <span aria-hidden="true">{STATE_TEXT[step.state].mark}</span> {step.label}
                  </span>
                  <span className="text-dim">
                    {STATE_TEXT[step.state].label} · {step.frequency}
                  </span>
                </button>
                {selected?.key === step.key && (
                  <AutomationDetail
                    step={step}
                    canAdvanced={canAdvanced}
                    slots={plan.slots.filter((x) => x.action !== 'unused' && x.action !== 'optional')}
                    custom={custom}
                    onCustom={onCustom}
                    disabled={busy}
                  />
                )}
              </li>
            ))}
        </ul>
      </div>

      {activate && analysis.waves && analysis.waves.length > 0 && (
        <WavePicker waves={analysis.waves} selected={waves} onChange={onWaves} disabled={busy} />
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={activate} onChange={(e) => onActivate(e.target.checked)} />
          Activer les automatisations prêtes (sinon elles sont enregistrées désactivées)
        </label>
        <button className="btn btn-primary" disabled={busy || !canManage} onClick={onApply}>
          <Icon name="check" className="size-4" /> Appliquer ce plan
        </button>
      </div>
    </section>
  );
}

const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const PARAM_LABEL: Record<string, string> = {
  weekday: 'Jour',
  time: 'Heure (Paris)',
  monthday: 'Jour du mois (1 à 28)',
  everyMinutes: 'Vérifier toutes les (minutes)',
  top: 'Membres affichés',
  periodDays: 'Période (jours)',
  hours: 'Durée (heures)',
};

/** Coche/décoche une automatisation en tenant compte du mode : seul l'écart par rapport au mode est mémorisé. */
function toggleAutomation(custom: PlanCustomization, step: AutomationStep, on: boolean): PlanCustomization {
  const exclude = custom.exclude.filter((k) => k !== step.key);
  const include = custom.include.filter((k) => k !== step.key);
  if (on)
    return {
      ...custom,
      exclude,
      include: step.state === 'excluded' && !custom.exclude.includes(step.key) ? [...include, step.key] : include,
    };
  return { ...custom, include, exclude: [...exclude, step.key] };
}

function SlotControls({
  step,
  channels,
  custom,
  onCustom,
  disabled,
}: {
  step: SlotStep;
  channels: { id: string; name: string }[];
  custom: PlanCustomization;
  onCustom: (c: PlanCustomization) => void;
  disabled: boolean;
}) {
  const [name, setName] = useState(custom.rename[step.slot] ?? '');
  const bound = custom.bind[step.slot] ?? '';
  const set = (patch: Partial<PlanCustomization>) => onCustom({ ...custom, ...patch });
  return (
    <div className="mt-2 grid gap-2 border-t border-line pt-2">
      {step.action === 'create' && (
        <label className="block">
          <span className="text-dim">Nom du salon à créer</span>
          <input
            className="input mt-1 w-full"
            value={name}
            maxLength={60}
            placeholder={step.name}
            disabled={disabled}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              const rename = { ...custom.rename };
              if (name.trim()) rename[step.slot] = name.trim();
              else delete rename[step.slot];
              if ((rename[step.slot] ?? '') !== (custom.rename[step.slot] ?? '')) set({ rename });
            }}
          />
        </label>
      )}
      <label className="block">
        <span className="text-dim">Utiliser un salon existant</span>
        <select
          className="input mt-1 w-full"
          value={bound}
          disabled={disabled}
          onChange={(e) => {
            const bind = { ...custom.bind };
            if (e.target.value) bind[step.slot] = e.target.value;
            else delete bind[step.slot];
            set({ bind });
          }}
        >
          <option value="">Selon le plan (réutiliser ou créer)</option>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function VolumePanel({ plan, customised, onReset, busy }: { plan: InstallPlan; customised: boolean; onReset: () => void; busy: boolean }) {
  const v = plan.volume;
  const RISK: Record<string, string> = { ok: 'Calme', attention: 'À surveiller', risque: 'Risque de spam' };
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">Volume de publications prévu</h3>
        {customised && (
          <button className="btn-quiet text-sm" disabled={busy} onClick={onReset}>
            Réinitialiser mes choix
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-dim">
        {v.totalScheduledPerDay} message(s) programmé(s) par jour en moyenne
        {v.totalAlertsMaxPerDay > 0
          ? `, plus au plus ${v.totalAlertsMaxPerDay} alerte(s) par jour (seulement s’il y a quelque chose à signaler)`
          : ''}
        .
      </p>
      {v.perChannel.length > 0 && (
        <ul className="mt-2 grid gap-1 text-sm md:grid-cols-2">
          {v.perChannel.map((c) => (
            <li key={c.slot} className="flex items-center justify-between gap-2">
              <span>#{c.name}</span>
              <span className="text-dim">
                {c.scheduledPerDay}/jour{c.alertsMaxPerDay > 0 ? ` + ≤ ${c.alertsMaxPerDay} alertes` : ''} ·{' '}
                <span className={c.risk === 'ok' ? '' : 'text-gold'}>{RISK[c.risk]}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {v.warnings.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm text-gold">
          {v.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AutomationDetail({
  step,
  canAdvanced,
  slots,
  custom,
  onCustom,
  disabled,
}: {
  step: AutomationStep;
  canAdvanced: boolean;
  slots: SlotStep[];
  custom: PlanCustomization;
  onCustom: (c: PlanCustomization) => void;
  disabled: boolean;
}) {
  const tunable = Object.keys(step.params).filter((k) => k in PARAM_LABEL);
  const setParam = (name: string, value: string | number) =>
    onCustom({ ...custom, params: { ...custom.params, [step.key]: { ...(custom.params[step.key] ?? {}), [name]: value } } });
  return (
    <div className="mt-2 space-y-3">
      {step.state !== 'excluded' && (
        <div className="grid gap-3 rounded-lg border border-line p-3 md:grid-cols-2">
          <label className="block text-sm">
            <span className="text-dim">Salon d’accueil (regrouper plusieurs automatisations dans un même salon)</span>
            <select
              className="input mt-1 w-full"
              value={custom.group[step.key] ?? step.slot ?? ''}
              disabled={disabled}
              onChange={(e) => {
                const group = { ...custom.group };
                if (e.target.value && e.target.value !== step.slot) group[step.key] = e.target.value;
                else delete group[step.key];
                onCustom({ ...custom, group });
              }}
            >
              {slots.map((x) => (
                <option key={x.slot} value={x.slot}>
                  {x.access === 'perms' ? '🔒 ' : '# '}
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {tunable.map((name) => (
            <label key={name} className="block text-sm">
              <span className="text-dim">{PARAM_LABEL[name]}</span>
              {name === 'weekday' ? (
                <select
                  className="input mt-1 w-full"
                  value={Number(step.params[name])}
                  disabled={disabled}
                  onChange={(e) => setParam(name, Number(e.target.value))}
                >
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i + 1}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : name === 'time' ? (
                <input
                  className="input mt-1 w-full"
                  type="time"
                  value={String(step.params[name])}
                  disabled={disabled}
                  onChange={(e) => e.target.value && setParam(name, e.target.value)}
                />
              ) : (
                <input
                  className="input mt-1 w-full"
                  type="number"
                  value={Number(step.params[name])}
                  disabled={disabled}
                  onChange={(e) => Number.isFinite(e.target.valueAsNumber) && setParam(name, e.target.valueAsNumber)}
                />
              )}
            </label>
          ))}
        </div>
      )}
      <AutomationInfo step={step} canAdvanced={canAdvanced} />
    </div>
  );
}

function AutomationInfo({ step, canAdvanced }: { step: AutomationStep; canAdvanced: boolean }) {
  return (
    <div className="mt-2 grid gap-4 rounded-lg border border-line p-3 lg:grid-cols-2">
      <dl className="space-y-1 text-sm">
        <Row k="Pourquoi" v={step.why} />
        <Row k="Fréquence" v={step.frequency} />
        <Row k="Horaire" v={step.schedule} />
        <Row k="Seuils" v={step.thresholds} />
        <Row k="Mentions" v={step.mention} />
        <Row k="Confidentialité" v={step.confidentiality} />
        <Row k="Anti-spam" v={step.antiSpam} />
        {step.reasons.map((r) => (
          <Row key={r} k="Remarque" v={r} />
        ))}
        {step.next.length > 0 && (
          <Row
            k="Prochaines exécutions"
            v={step.next
              .slice(0, 3)
              .map((n) => dateFr(n.at))
              .join(' · ')}
          />
        )}
        {!canAdvanced && (
          <p className="text-dim">Les textes et horaires recommandés ne seront appliqués qu’avec le droit « automation.advanced ».</p>
        )}
        <p className="pt-1 text-dim">
          Après l’installation, vous pouvez modifier le message, la couleur, l’illustration, les jours et la destination de cette
          automatisation dans{' '}
          <a className="underline" href="/admin/automatisation">
            Automatisation
          </a>{' '}
          (carte de l’automatisation) ou dans l’
          <a className="underline" href="/admin/automatisation/studio">
            atelier de messages
          </a>
          , sans toucher à aucun fichier.
        </p>
      </dl>
      <div>
        <p className="mb-1 text-sm text-dim">Aperçu (valeurs fictives)</p>
        <DiscordEmbedPreview
          botName="El Zobbot"
          banner={null}
          thumbnail={null}
          message={{
            embeds: [
              {
                title: step.title ?? step.preview?.title ?? step.label,
                description: step.body ?? step.preview?.description ?? undefined,
                ...(step.preview?.fields.length ? { fields: step.preview.fields } : {}),
                ...(step.color !== null ? { color: step.color } : {}),
              },
            ],
          }}
        />
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="inline text-dim">{k} : </dt>
      <dd className="inline">{v}</dd>
    </div>
  );
}
