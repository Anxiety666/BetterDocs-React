'use client';

import { GameIcon } from '@/components/ui/game-icon';
import { NOTIF_ICON } from '@/lib/premium-art';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from '../feedback';
import { Field } from '../ui/setting';
import { Empty, ErrorBox, Loading } from '../ui/states';

interface Rule {
  key: string;
  label: string;
  source: string;
  financial: boolean;
  reversible: boolean;
  defaultPoints: number;
  points: number;
  defaultCap: number | null;
  weeklyCap: number | null;
  enabled: boolean;
  diminishAfter: number | null;
  configurable: boolean;
}
interface Award {
  id: string;
  at: string;
  member: string;
  userId: string;
  rule: string;
  kind: string;
  points: number;
  reason: string | null;
  reversed: boolean;
  reversible: boolean;
}
interface ChallengeRow {
  id: string;
  title: string;
  description: string;
  period: string;
  metric: string;
  target: number;
  rewardXp: number;
  active: boolean;
  system: boolean;
}
interface GoalRow {
  id: string;
  title: string;
  state: string;
  value: number;
  target: number;
  rewardXp: number;
  financial: boolean;
}
interface SeasonRow {
  id: string;
  number: number;
  name: string;
  status: string;
  startsAt: string;
  endsAt: string | null;
  _count: { results: number };
}
interface Settings {
  enabled: boolean;
  rankingsEnabled: boolean;
  seasonsEnabled: boolean;
  minAttendeesForXp: number;
  notifyChannelId: string | null;
  notifyLevelUps: boolean;
  notifyTrophies: boolean;
  notifyGoals: boolean;
  notifyMinLevel: number;
  notifyMinRarity: string;
  disabledFeatures: string[];
}
interface Data {
  settings: Settings;
  rules: Rule[];
  challenges: ChallengeRow[];
  goals: GoalRow[];
  seasons: SeasonRow[];
  counts: { members: number; events: number; trophies: number };
  failedNotices?: { id: string; kind: string; reason: string; failedAt: string; retries: number }[];
  awards: Award[];
  abuse: { userId: string; member?: string; reason: string; detail?: string }[];
  metrics: { key: string }[];
  suggestions: { key: string; title: string; description: string }[];
}

const TABS = [
  ['reglages', 'Réglages'],
  ['regles', 'Règles d’expérience'],
  ['attributions', 'Attributions'],
  ['defis', 'Défis'],
  ['objectifs', 'Objectifs'],
  ['saisons', 'Saisons'],
  ['reprise', 'Reprise de l’historique'],
] as const;
type Tab = (typeof TABS)[number][0];
const PERIODS: [string, string][] = [
  ['DAILY', 'Quotidien'],
  ['WEEKLY', 'Hebdomadaire'],
  ['MONTHLY', 'Mensuel'],
  ['PERMANENT', 'Permanent'],
  ['EVENT', 'Événement'],
];
const FEATURES: [string, string][] = [
  ['trophies', 'Trophées'],
  ['titles', 'Titres'],
  ['challenges', 'Défis'],
  ['goals', 'Objectifs collectifs'],
];

export function ProgressionAdmin({ csrfToken, canManage }: { csrfToken: string; canManage: boolean }) {
  const fb = useFeedback();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('reglages');
  const reload = () => setTick((t) => t + 1);

  useEffect(() => {
    let live = true;
    void api<Data>('/api/admin/progression', csrfToken).then((r) => {
      if (!live) return;
      if (r.ok) {
        setData(r.data);
        setErr(null);
      } else setErr(r.message);
    });
    return () => {
      live = false;
    };
  }, [csrfToken, tick]);

  /** Écriture : message d'erreur du serveur affiché tel quel, rechargement après succès. */
  // Anti-abus : si l'administrateur figure parmi les bénéficiaires (ou si la hausse est forte), le serveur demande une confirmation
  // explicite ; elle est journalisée. Rien n'est enregistré avant.
  const [confirmNeeded, setConfirmNeeded] = useState<{ url: string; method: string; json: unknown; ok: string; message: string } | null>(
    null,
  );
  const send = async (url: string, method: string, json: unknown, ok: string): Promise<boolean> => {
    const r = await api(url, csrfToken, { method, ...(json === undefined ? {} : { json }) });
    if (r.ok) {
      fb.success(ok);
      setConfirmNeeded(null);
      reload();
      return true;
    }
    if (r.code === 'beneficiary_conflict' && json && typeof json === 'object') {
      setConfirmNeeded({ url, method, json, ok, message: r.message });
      return false;
    }
    fb.error(r.message);
    return false;
  };

  if (err) return <ErrorBox message={err} onRetry={reload} />;
  if (!data) return <Loading />;
  const ro = !canManage;

  return (
    <div className="space-y-5">
      {confirmNeeded && (
        <div role="alertdialog" aria-labelledby="confirm-ben" className="card space-y-3 border-[var(--u,#c0392b)] p-4">
          <p id="confirm-ben" className="font-medium">
            Confirmation nécessaire
          </p>
          <p className="text-sm">{confirmNeeded.message}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn"
              onClick={() =>
                void send(
                  confirmNeeded.url,
                  confirmNeeded.method,
                  { ...(confirmNeeded.json as object), acknowledgeBeneficiaries: true },
                  confirmNeeded.ok,
                )
              }
            >
              Confirmer et enregistrer
            </button>
            <button type="button" className="btn-quiet" onClick={() => setConfirmNeeded(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {ro && <p className="card p-3 text-sm text-dim">Lecture seule : « Gérer la configuration » est nécessaire pour modifier.</p>}
      <p className="text-sm text-dim">
        {data.counts.members} membre(s) suivis · {data.counts.events} événements d’expérience · {data.counts.trophies} trophées attribués.
      </p>
      <div role="tablist" aria-label="Sections" className="prog-tabs">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className="prog-tab" onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'reglages' && (
        <>
          <SettingsPanel
            s={data.settings}
            ro={ro}
            onSave={(b) => send('/api/admin/progression/settings', 'PUT', b, 'Réglages enregistrés.')}
          />
          <FailedNotices rows={data.failedNotices ?? []} ro={ro} send={send} />
        </>
      )}
      {tab === 'regles' && <RulesPanel rules={data.rules} ro={ro} send={send} />}
      {tab === 'attributions' && <AwardsPanel data={data} ro={ro} send={send} />}
      {tab === 'defis' && <ChallengesPanel data={data} ro={ro} send={send} />}
      {tab === 'objectifs' && <GoalsPanel data={data} ro={ro} send={send} />}
      {tab === 'saisons' && <SeasonsPanel seasons={data.seasons} ro={ro} send={send} />}
      {tab === 'reprise' && <HistoryPanel ro={ro} csrf={csrfToken} onDone={reload} />}
    </div>
  );
}

type Send = (url: string, method: string, json: unknown, ok: string) => Promise<boolean>;

function Toggle({
  id,
  label,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function SettingsPanel({ s, ro, onSave }: { s: Settings; ro: boolean; onSave: (b: unknown) => Promise<boolean> }) {
  const [f, setF] = useState(s);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <form
      className="card space-y-4 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave({
          enabled: f.enabled,
          rankingsEnabled: f.rankingsEnabled,
          seasonsEnabled: f.seasonsEnabled,
          minAttendeesForXp: f.minAttendeesForXp,
          notifyChannelId: f.notifyChannelId,
          notifyLevelUps: f.notifyLevelUps,
          notifyTrophies: f.notifyTrophies,
          notifyGoals: f.notifyGoals,
          notifyMinLevel: f.notifyMinLevel,
          notifyMinRarity: f.notifyMinRarity,
          disabledFeatures: f.disabledFeatures,
        });
      }}
    >
      <fieldset className="space-y-2" disabled={ro}>
        <legend className="sec-title">Fonctionnement</legend>
        <Toggle
          id="p-en"
          label="Activer la progression (rien n’est compté avant l’activation)"
          checked={f.enabled}
          onChange={(v) => set('enabled', v)}
        />
        <Toggle
          id="p-rk"
          label="Classements (seuls les membres qui l’ont choisi y figurent)"
          checked={f.rankingsEnabled}
          onChange={(v) => set('rankingsEnabled', v)}
        />
        <Toggle id="p-se" label="Saisons" checked={f.seasonsEnabled} onChange={(v) => set('seasonsEnabled', v)} />
        {FEATURES.map(([k, l]) => (
          <Toggle
            key={k}
            id={`p-f-${k}`}
            label={`${l} activés`}
            checked={!f.disabledFeatures.includes(k)}
            onChange={(v) => set('disabledFeatures', v ? f.disabledFeatures.filter((x) => x !== k) : [...f.disabledFeatures, k])}
          />
        ))}
        <Field
          label="Participants minimum pour qu’une opération rapporte"
          htmlFor="p-min"
          info={{
            what: 'Une opération avec moins de présents ne donne aucune expérience.',
            recommended: '3 : empêche de gagner de l’expérience seul.',
          }}
        >
          <input
            id="p-min"
            type="number"
            min={1}
            max={50}
            className="input w-24"
            value={f.minAttendeesForXp}
            onChange={(e) => set('minAttendeesForXp', Number(e.target.value))}
          />
        </Field>
      </fieldset>
      <fieldset className="space-y-2" disabled={ro}>
        <legend className="sec-title flex items-center gap-2">
          <GameIcon id={NOTIF_ICON.bell} size={32} />
          Notifications Discord (désactivées par défaut)
        </legend>
        <Field
          label="Identifiant du salon"
          htmlFor="p-ch"
          info={{
            what: 'Salon où le bot annonce les montées de niveau et trophées marquants.',
            requires: 'Le bot doit pouvoir y écrire. Seuls les membres qui ont rendu leur progression visible sont cités, sans mention.',
          }}
        >
          <input
            id="p-ch"
            className="input"
            inputMode="numeric"
            value={f.notifyChannelId ?? ''}
            onChange={(e) => set('notifyChannelId', e.target.value.trim() || null)}
          />
        </Field>
        <Toggle id="p-n1" label="Montées de niveau" checked={f.notifyLevelUps} onChange={(v) => set('notifyLevelUps', v)} />
        <Toggle id="p-n2" label="Trophées marquants" checked={f.notifyTrophies} onChange={(v) => set('notifyTrophies', v)} />
        <Toggle id="p-n3" label="Objectifs collectifs atteints" checked={f.notifyGoals} onChange={(v) => set('notifyGoals', v)} />
        <Field label="Niveau minimal annoncé" htmlFor="p-nl" info={{ what: 'Évite d’annoncer chaque petit palier.', recommended: '10' }}>
          <input
            id="p-nl"
            type="number"
            min={1}
            max={100}
            className="input w-24"
            value={f.notifyMinLevel}
            onChange={(e) => set('notifyMinLevel', Number(e.target.value))}
          />
        </Field>
        <Field label="Rareté minimale annoncée" htmlFor="p-nr">
          <select id="p-nr" className="input w-48" value={f.notifyMinRarity} onChange={(e) => set('notifyMinRarity', e.target.value)}>
            {['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'].map((r) => (
              <option key={r} value={r}>
                {{ COMMON: 'Commun', UNCOMMON: 'Peu commun', RARE: 'Rare', EPIC: 'Épique', LEGENDARY: 'Légendaire' }[r]}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>
      {!ro && (
        <button type="submit" className="btn btn-primary">
          Enregistrer
        </button>
      )}
    </form>
  );
}

const NOTICE_REASON: Record<string, string> = {
  channel_refused: 'Le salon a refusé le message (supprimé ou droits du bot retirés). Corrigez le salon puis relancez.',
  attempts_exhausted: 'Plusieurs tentatives ont échoué ou ont été interrompues. Relancez quand Discord est de nouveau joignable.',
};
const NOTICE_KIND: Record<string, string> = { LEVEL_UP: 'Niveau', TROPHY: 'Trophée', GOAL: 'Objectif collectif' };
/** Notifications abandonnées après leurs tentatives : cause expliquée, reprise manuelle (3 fois au plus, sans doublon). */
function FailedNotices({ rows, ro, send }: { rows: NonNullable<Data['failedNotices']>; ro: boolean; send: Send }) {
  if (!rows.length) return null;
  return (
    <section className="card mt-6 space-y-3 p-4" aria-labelledby="notices-failed">
      <h3 id="notices-failed" className="font-semibold">
        Notifications en échec ({rows.length})
      </h3>
      <p className="text-sm text-dim">
        Ces annonces n’ont pas pu être publiées. Elles ne sont jamais renvoyées toutes seules : relancez-les une fois la cause réglée.
      </p>
      <ul className="space-y-2">
        {rows.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center gap-3 text-sm">
            <span className="chip">{NOTICE_KIND[n.kind] ?? n.kind}</span>
            <span className="min-w-0 flex-1 text-dim">{NOTICE_REASON[n.reason] ?? 'Échec d’envoi.'}</span>
            <span className="text-xs text-dim">
              {new Date(n.failedAt).toLocaleString('fr-FR')} · reprises : {n.retries}/3
            </span>
            {!ro && (
              <button
                type="button"
                className="btn !py-1.5"
                disabled={n.retries >= 3}
                onClick={() => void send(`/api/admin/progression/notices/${n.id}/retry`, 'POST', {}, 'Envoi relancé.')}
              >
                Relancer l’envoi
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RulesPanel({ rules, ro, send }: { rules: Rule[]; ro: boolean; send: Send }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-dim">
        Une modification ne s’applique qu’aux événements futurs : l’expérience déjà attribuée n’est jamais recalculée.
      </p>
      <ul className="space-y-2">
        {rules.map((r) => (
          <RuleRow key={r.key} r={r} ro={ro} send={send} />
        ))}
      </ul>
    </div>
  );
}
function RuleRow({ r, ro, send }: { r: Rule; ro: boolean; send: Send }) {
  const [pts, setPts] = useState(String(r.points));
  const [cap, setCap] = useState(r.weeklyCap === null ? '' : String(r.weeklyCap));
  const [on, setOn] = useState(r.enabled);
  const changed = r.configurable && (Number(pts) !== r.points || (cap === '' ? null : Number(cap)) !== r.weeklyCap || on !== r.enabled);
  return (
    <li className="card flex flex-wrap items-center gap-3 p-3">
      <div className="min-w-0 flex-1" style={{ minWidth: '14rem' }}>
        <p className="font-medium">{r.label}</p>
        <p className="text-xs text-dim">
          {r.source}
          {r.financial ? ' · financière (jamais visible des autres membres)' : ''}
          {r.reversible ? ' · annulée si l’opération est annulée' : ''}
        </p>
      </div>
      {r.configurable ? (
        <>
          <label className="text-xs text-dim">
            Points
            <input
              aria-label={`Points : ${r.label}`}
              type="number"
              className="input ml-1 w-20"
              disabled={ro}
              value={pts}
              onChange={(e) => setPts(e.target.value)}
            />
          </label>
          <label className="text-xs text-dim">
            Plafond/sem.
            <input
              aria-label={`Plafond hebdomadaire : ${r.label}`}
              type="number"
              className="input ml-1 w-20"
              disabled={ro}
              value={cap}
              placeholder="aucun"
              onChange={(e) => setCap(e.target.value)}
            />
          </label>
          <Toggle id={`r-${r.key}`} label="Active" checked={on} disabled={ro} onChange={setOn} />
          {!ro && (
            <>
              <button
                type="button"
                className="btn !py-1.5"
                disabled={!changed}
                onClick={() =>
                  void send(
                    `/api/admin/progression/rules/${r.key}`,
                    'PUT',
                    { points: Number(pts), weeklyCap: cap === '' ? null : Number(cap), enabled: on },
                    'Règle enregistrée.',
                  )
                }
              >
                Enregistrer
              </button>
              <button
                type="button"
                className="btn-quiet text-sm"
                onClick={() => void send(`/api/admin/progression/rules/${r.key}`, 'DELETE', undefined, 'Valeurs par défaut rétablies.')}
              >
                Par défaut ({r.defaultPoints})
              </button>
            </>
          )}
        </>
      ) : (
        <span className="text-sm text-dim">{r.points} pts · réglée par le défi, l’objectif ou le trophée</span>
      )}
    </li>
  );
}

function AwardsPanel({ data, ro, send }: { data: Data; ro: boolean; send: Send }) {
  const [userId, setUserId] = useState('');
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [why, setWhy] = useState<Record<string, string>>({});
  // Clé d'idempotence : une par formulaire ouvert, renouvelée après un succès. Un double clic ou un renvoi réseau ne crée jamais de doublon.
  const [awardKey, setAwardKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  return (
    <div className="space-y-6">
      {!ro && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (sending) return;
            setSending(true);
            void send(
              '/api/admin/progression/awards',
              'POST',
              { userId, points: Number(points), reason, idempotencyKey: awardKey },
              'Attribution enregistrée.',
            )
              .then((ok) => {
                if (ok) {
                  setPoints('');
                  setReason('');
                  setAwardKey(crypto.randomUUID());
                }
              })
              .finally(() => setSending(false));
          }}
        >
          <h2 className="sec-title">Attribution manuelle</h2>
          <p className="text-sm text-dim">
            Un motif de 5 à 300 caractères est obligatoire ; jamais de points négatifs (utilisez l’annulation). L’attribution est
            journalisée.
          </p>
          <div className="flex flex-wrap gap-3">
            <Field label="Identifiant du membre (site)" htmlFor="aw-u">
              <input id="aw-u" className="input" required value={userId} onChange={(e) => setUserId(e.target.value)} />
            </Field>
            <Field label="Points (1 à 1000)" htmlFor="aw-p">
              <input
                id="aw-p"
                type="number"
                min={1}
                max={1000}
                required
                className="input w-28"
                value={points}
                onChange={(e) => setPoints(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Motif" htmlFor="aw-r">
            <textarea
              id="aw-r"
              className="input min-h-20 w-full"
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <button type="submit" className="btn btn-primary">
            Attribuer
          </button>
        </form>
      )}
      <section className="space-y-2" aria-labelledby="ab">
        <h2 id="ab" className="sec-title">
          Signaux à relire
        </h2>
        {data.abuse.length === 0 ? (
          <Empty>Aucun comportement inhabituel détecté.</Empty>
        ) : (
          <ul className="space-y-2">
            {data.abuse.map((a, i) => (
              <li key={i} className="card p-3 text-sm">
                <strong>{a.member ?? a.userId}</strong> — {a.reason}
                {a.detail ? <span className="text-dim"> ({a.detail})</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2" aria-labelledby="ra">
        <h2 id="ra" className="sec-title">
          Dernières attributions
        </h2>
        <ul className="space-y-2">
          {data.awards.map((a) => (
            <li key={a.id} className="card flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1" style={{ minWidth: '12rem' }}>
                <p className="text-sm">
                  <strong>{a.member}</strong> · {a.rule}
                  {a.reversed && <span className="ml-2 chip">annulée</span>}
                </p>
                <p className="text-xs text-dim">
                  {formatDate(a.at)}
                  {a.reason ? ` · ${a.reason}` : ''}
                </p>
              </div>
              <span className="stat-num tabular-nums">
                {a.points > 0 ? '+' : ''}
                {a.points}
              </span>
              {!ro && a.reversible && (
                <>
                  <input
                    aria-label="Motif de l’annulation"
                    className="input w-48"
                    placeholder="Motif (5 car. min.)"
                    value={why[a.id] ?? ''}
                    onChange={(e) => setWhy((p) => ({ ...p, [a.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="btn !py-1.5"
                    onClick={() =>
                      void send(
                        `/api/admin/progression/awards/${a.id}/reverse`,
                        'POST',
                        { reason: why[a.id] ?? '' },
                        'Attribution annulée.',
                      )
                    }
                  >
                    Annuler
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ChallengesPanel({ data, ro, send }: { data: Data; ro: boolean; send: Send }) {
  const [f, setF] = useState({
    title: '',
    description: '',
    period: 'WEEKLY',
    metric: data.metrics[0]?.key ?? '',
    target: '3',
    rewardXp: '20',
  });
  return (
    <div className="space-y-6">
      <ul className="space-y-2">
        {data.challenges.map((c) => (
          <li key={c.id} className="card flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1" style={{ minWidth: '12rem' }}>
              <p className="font-medium">
                {c.title} {c.system && <span className="chip">fourni</span>}
              </p>
              <p className="text-xs text-dim">
                {PERIODS.find(([k]) => k === c.period)?.[1]} · {c.metric} ≥ {c.target} · +{c.rewardXp} pts
              </p>
            </div>
            {!ro && (
              <button
                type="button"
                className="btn !py-1.5"
                onClick={() =>
                  void send(
                    `/api/admin/progression/challenges/${c.id}`,
                    'PUT',
                    {
                      title: c.title,
                      description: c.description,
                      period: c.period,
                      metric: c.metric,
                      target: c.target,
                      rewardXp: c.rewardXp,
                      active: !c.active,
                    },
                    c.active ? 'Défi désactivé.' : 'Défi activé.',
                  )
                }
              >
                {c.active ? 'Désactiver' : 'Activer'}
              </button>
            )}
          </li>
        ))}
        {data.challenges.length === 0 && <Empty>Aucun défi.</Empty>}
      </ul>
      {!ro && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send(
              '/api/admin/progression/challenges',
              'POST',
              {
                title: f.title,
                description: f.description,
                period: f.period,
                metric: f.metric,
                target: Number(f.target),
                rewardXp: Number(f.rewardXp),
                active: true,
              },
              'Défi créé.',
            );
          }}
        >
          <h2 className="sec-title">Nouveau défi</h2>
          <div className="flex flex-wrap gap-3">
            <Field label="Titre" htmlFor="c-t">
              <input
                id="c-t"
                className="input"
                required
                maxLength={100}
                value={f.title}
                onChange={(e) => setF({ ...f, title: e.target.value })}
              />
            </Field>
            <Field label="Période" htmlFor="c-p">
              <select id="c-p" className="input" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })}>
                {PERIODS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Mesure" htmlFor="c-m">
              <select id="c-m" className="input" value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value })}>
                {data.metrics.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.key}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Objectif" htmlFor="c-o">
              <input
                id="c-o"
                type="number"
                min={1}
                className="input w-24"
                value={f.target}
                onChange={(e) => setF({ ...f, target: e.target.value })}
              />
            </Field>
            <Field label="Récompense (points)" htmlFor="c-r">
              <input
                id="c-r"
                type="number"
                min={0}
                className="input w-24"
                value={f.rewardXp}
                onChange={(e) => setF({ ...f, rewardXp: e.target.value })}
              />
            </Field>
          </div>
          <button type="submit" className="btn btn-primary">
            Créer le défi
          </button>
        </form>
      )}
    </div>
  );
}

function GoalsPanel({ data, ro, send }: { data: Data; ro: boolean; send: Send }) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-dim">
        Un objectif financier compte des contributions et ne modifie jamais la banque ; il reste invisible des membres sans droit financier.
      </p>
      <ul className="space-y-2">
        {data.goals.map((g) => (
          <li key={g.id} className="card p-3 text-sm">
            <strong>{g.title}</strong> · {g.value}/{g.target} · +{g.rewardXp} pts ·{' '}
            {g.state === 'COMPLETED' ? 'atteint' : g.state === 'EXPIRED' ? 'expiré' : 'en cours'}
            {g.financial && <span className="ml-2 chip">financier</span>}
          </li>
        ))}
        {data.goals.length === 0 && <Empty>Aucun objectif.</Empty>}
      </ul>
      {!ro && (
        <section className="space-y-2" aria-labelledby="sg">
          <h2 id="sg" className="sec-title">
            Créer depuis une suggestion
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.suggestions.map((s) => (
              <li key={s.key} className="card flex items-center justify-between gap-3 p-3">
                <div>
                  <p className="font-medium">{s.title}</p>
                  <p className="text-xs text-dim">{s.description}</p>
                </div>
                <button
                  type="button"
                  className="btn !py-1.5"
                  onClick={() => void send('/api/admin/progression/goals', 'POST', { suggestion: s.key }, 'Objectif créé.')}
                >
                  Créer
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SeasonsPanel({ seasons, ro, send }: { seasons: SeasonRow[]; ro: boolean; send: Send }) {
  const [name, setName] = useState('');
  return (
    <div className="space-y-6">
      <p className="text-sm text-dim">
        Une saison est un classement à part : jamais de remise à zéro des trophées ni du niveau, et un Wipe n’en crée pas automatiquement.
      </p>
      <ul className="space-y-2">
        {seasons.map((s) => (
          <li key={s.id} className="card flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                Saison {s.number} · {s.name}
              </p>
              <p className="text-xs text-dim">
                {formatDate(s.startsAt)}
                {s.endsAt ? ` → ${formatDate(s.endsAt)}` : ''} ·{' '}
                {s.status === 'ACTIVE' ? 'en cours' : `terminée (${s._count.results} résultats)`}
              </p>
            </div>
            {!ro && s.status === 'ACTIVE' && (
              <button
                type="button"
                className="btn !py-1.5"
                onClick={() => void send(`/api/admin/progression/seasons/${s.id}/close`, 'POST', { confirm: true }, 'Saison clôturée.')}
              >
                Clôturer
              </button>
            )}
          </li>
        ))}
        {seasons.length === 0 && <Empty>Aucune saison.</Empty>}
      </ul>
      {!ro && (
        <form
          className="card flex flex-wrap items-end gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send('/api/admin/progression/seasons', 'POST', { name }, 'Saison créée.').then((ok) => ok && setName(''));
          }}
        >
          <Field label="Nom de la nouvelle saison" htmlFor="s-n">
            <input id="s-n" className="input" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <button type="submit" className="btn btn-primary">
            Démarrer
          </button>
        </form>
      )}
    </div>
  );
}

interface HistResult {
  users?: number;
  awards?: number;
  points?: number;
  batchId?: string;
  fingerprint?: string;
  [k: string]: unknown;
}
function HistoryPanel({ ro, csrf, onDone }: { ro: boolean; csrf: string; onDone: () => void }) {
  const fb = useFeedback();
  const [from, setFrom] = useState('');
  const [preview, setPreview] = useState<HistResult | null>(null);
  const [batch, setBatch] = useState('');
  const iso = from ? new Date(`${from}T00:00:00.000Z`).toISOString() : '';
  const run = async (apply: boolean) => {
    const json = apply ? { from: iso, apply: true, fingerprint: preview?.fingerprint ?? '' } : { from: iso, apply: false };
    const r = await api<HistResult>('/api/admin/progression/history', csrf, { method: 'POST', json });
    if (!r.ok) {
      if (apply) setPreview(null); // simulation périmée : il faut la relancer
      return fb.error(r.message);
    }
    setPreview(r.data);
    if (apply) {
      fb.success('Reprise appliquée.');
      if (r.data.batchId) setBatch(r.data.batchId);
      onDone();
    }
  };
  const resume = async () => {
    const r = await api('/api/admin/progression/history', csrf, { method: 'POST', json: { resume: batch } });
    if (r.ok) {
      fb.success('Reprise terminée.');
      onDone();
    } else fb.error(r.message);
  };
  const revert = async () => {
    const r = await api(`/api/admin/progression/history/${encodeURIComponent(batch)}/revert`, csrf, { method: 'POST', json: {} });
    if (r.ok) {
      fb.success('Reprise compensée.');
      onDone();
    } else fb.error(r.message);
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-dim">
        Rejoue l’activité passée depuis une date, sans jamais créditer deux fois un même événement ni toucher aux finances. Simulez d’abord
        : l’aperçu n’écrit rien, et l’application est refusée si les données ont changé depuis la simulation.
      </p>
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <Field label="À partir du" htmlFor="h-d">
          <input id="h-d" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <button type="button" className="btn" disabled={!from || ro} onClick={() => void run(false)}>
          Simuler
        </button>
        <button type="button" className="btn btn-primary" disabled={!from || ro || !preview} onClick={() => void run(true)}>
          Appliquer
        </button>
      </div>
      {preview && <pre className="card overflow-x-auto p-3 text-xs">{JSON.stringify(preview, null, 2)}</pre>}
      {!ro && (
        <div className="card flex flex-wrap items-end gap-3 p-4">
          <Field label="Identifiant du lot à compenser" htmlFor="h-b">
            <input id="h-b" className="input" value={batch} onChange={(e) => setBatch(e.target.value)} />
          </Field>
          <button type="button" className="btn" disabled={!batch} onClick={() => void resume()}>
            Reprendre le lot interrompu
          </button>
          <button type="button" className="btn" disabled={!batch} onClick={() => void revert()}>
            Compenser le lot
          </button>
        </div>
      )}
    </div>
  );
}
