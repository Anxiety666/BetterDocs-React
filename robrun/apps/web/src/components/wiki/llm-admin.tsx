'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Field, type SettingInfo } from '../ui/setting';
import { ErrorBox, Loading } from '../ui/states';

/**
 * Centre d'administration de la couche « modèle de langage » (phase 13.2.1). Tout est désactivé par défaut. Les clés d'API ne sont jamais
 * affichées ni saisies ici : seule leur présence l'est (elles se règlent dans l'environnement du serveur). Les coûts sont des ESTIMATIONS.
 */
type Mode = 'economique' | 'equilibre' | 'qualite' | 'sans_ia';
interface ProviderSettings {
  enabled: boolean;
  model: string;
  allowPaid: boolean;
  dailyRequests: number;
  monthlyRequests: number;
  dailyTokens: number;
  monthlyTokens: number;
  monthlyBudgetMicros: number;
  priceInPerM: number;
  priceOutPerM: number;
  timeoutMs: number;
}
interface Settings {
  enabled: boolean;
  mode: Mode;
  order: string[];
  providers: Record<string, ProviderSettings>;
  perUserPerMinute: number;
  perUserPerDay: number;
  globalMonthlyBudgetMicros: number;
  sendPreferences: boolean;
  maxOutputTokens: number;
}
interface Totals {
  requests: number;
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
}
interface ProviderView {
  id: string;
  label: string;
  paid: boolean;
  host: string;
  note: string;
  presetModel: string;
  freeDailyRequests: number | null;
  keyPresent: boolean;
  loaded: boolean;
  settings: ProviderSettings;
  circuitOpenUntil: number | null;
  consecutiveFailures: number;
  month: Totals;
  today: Totals;
}
interface Overview {
  settings: Settings;
  modes: { id: Mode; label: string; summary: string }[];
  providers: ProviderView[];
  envAllowed: boolean;
  stopped: boolean;
  usage: { month: Totals; today: Totals };
  quality: { openFlags: number; unresolvedQuestions: number };
  note: string;
}

const usd = (micros: number) => `${(micros / 1_000_000).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} $`;
const toMicros = (v: string) => Math.max(0, Math.round((Number.parseFloat(v.replace(',', '.')) || 0) * 1_000_000));

const MODE_INFO: SettingInfo = {
  what: 'Choisit jusqu’où l’assistant peut utiliser un modèle de langage externe.',
  why: 'Un seul réglage pour passer de « aucune donnée envoyée » à « qualité maximale », sans toucher aux plafonds.',
  effect:
    'Un mode ne peut jamais accorder un fournisseur payant, relever un plafond ni activer ce qui est désactivé : il restreint ou utilise davantage ce qui est déjà autorisé.',
  recommended: 'Économique tant qu’aucun volume réel n’a été mesuré.',
};
const PAID_INFO: SettingInfo = {
  what: 'Autorise les appels facturés pour ce fournisseur.',
  effect:
    'Sans cette case ET un plafond mensuel supérieur à 0, aucun appel payant n’est possible. La panne d’un fournisseur gratuit ne bascule jamais vers un fournisseur payant non autorisé.',
  recommended: 'Décoché.',
};

export function LlmAdmin({ csrfToken, canManage }: { csrfToken: string; canManage: boolean }) {
  const fb = useFeedback();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Overview>('/api/admin/llm', csrfToken);
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial (même convention que assistant-admin)
    void load();
  }, [load]);

  async function save(patch: unknown, ok = 'Réglage enregistré.') {
    setBusy(true);
    let r = await api('/api/admin/llm/settings', csrfToken, { method: 'PUT', json: patch });
    if (!r.ok && r.code === 'confirmation_requise') {
      // Changement sensible : l'administrateur principal confirme explicitement (un seul validateur suffit).
      const b = r.body as { changes?: string[]; spend?: string[]; phrase?: string };
      setBusy(false);
      const yes = await fb.confirm({
        title: 'Confirmer un changement sensible',
        message: `Ce changement peut engager une dépense ou envoyer des données à un fournisseur externe (${(b.changes ?? []).join(', ')}). Il sera journalisé à votre nom.`,
        confirmLabel: 'Je confirme',
        danger: true,
      });
      if (!yes || !b.phrase) return;
      setBusy(true);
      r = await api('/api/admin/llm/settings', csrfToken, { method: 'PUT', json: { ...(patch as object), confirmation: b.phrase } });
    }
    setBusy(false);
    if (!r.ok)
      return fb.error(
        r.code === 'administrateur_principal_requis'
          ? 'Seul un administrateur principal peut valider ce changement (dépense, activation ou tarif).'
          : r.message,
      );
    fb.success(ok);
    await load();
  }
  async function stop() {
    if (
      !(await fb.confirm({
        title: 'Arrêt général des appels',
        message: 'Tous les appels en cours sont interrompus et le modèle de langage est désactivé. L’assistant continue avec ses règles.',
        confirmLabel: 'Tout arrêter',
        danger: true,
      }))
    )
      return;
    setBusy(true);
    const r = await api('/api/admin/llm/stop', csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    fb.success('Appels arrêtés.');
    await load();
  }
  async function resume() {
    setBusy(true);
    const r = await api('/api/admin/llm/resume', csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    fb.success('Arrêt levé : le modèle reste désactivé tant que vous ne le réactivez pas.');
    await load();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading label="Chargement de la couche modèle de langage…" />;
  const s = data.settings;

  const recos: string[] = [];
  if (!data.envAllowed)
    recos.push(
      'Aucun appel n’est possible : la variable serveur LLM_ENABLED n’est pas à « on ». C’est le comportement voulu tant que vous n’avez rien décidé.',
    );
  if (data.envAllowed && !data.providers.some((p) => p.keyPresent && p.id !== 'simulated'))
    recos.push('Aucune clé de fournisseur n’est configurée dans l’environnement du serveur.');
  if (data.quality.unresolvedQuestions > 20 && s.mode === 'economique')
    recos.push(
      `${data.quality.unresolvedQuestions} questions sans réponse fiable : le mode « Équilibré » pourrait en rattraper davantage, dans la limite des quotas gratuits.`,
    );
  if (data.quality.openFlags > 0) recos.push(`${data.quality.openFlags} signalement(s) à relire dans l’encyclopédie.`);
  if (data.providers.some((p) => p.settings.allowPaid && p.settings.monthlyBudgetMicros === 0))
    recos.push('Un fournisseur est autorisé en payant sans plafond : aucun appel payant ne sera fait tant que le plafond reste à 0.');

  return (
    <section className="card space-y-5 p-5" aria-labelledby="llm-title" data-testid="llm-admin">
      <header className="space-y-1">
        <h2 id="llm-title" className="text-lg font-medium">
          Modèle de langage externe
        </h2>
        <p className="text-sm text-dim">
          Désactivé par défaut. L’assistant fonctionne sans lui ; il ne sert qu’à rattraper certaines questions ou rédiger une synthèse.
          Jamais d’identité, de donnée de clan ni d’historique envoyés.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-4">
        <Tile label="État" value={data.stopped ? 'Arrêté' : s.enabled && data.envAllowed && s.mode !== 'sans_ia' ? 'Actif' : 'Inactif'} />
        <Tile label="Requêtes aujourd’hui" value={data.usage.today.requests.toLocaleString('fr-FR')} />
        <Tile label="Requêtes ce mois" value={data.usage.month.requests.toLocaleString('fr-FR')} />
        <Tile label="Coût estimé du mois" value={usd(data.usage.month.costMicros)} />
      </div>
      <p className="text-xs text-muted">{data.note}</p>

      {recos.length > 0 && (
        <div role="note" className="rounded-lg border border-line p-3 text-sm">
          <p className="font-medium">Recommandations</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-dim">
            {recos.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {!canManage && (
        <p className="text-sm text-dim">
          Lecture seule : modifier ces réglages demande « Administrer l’encyclopédie » et « Gérer la configuration du site ».
        </p>
      )}

      <fieldset className="space-y-2" disabled={!canManage || busy}>
        <legend className="text-sm font-medium">Mode de fonctionnement</legend>
        <p className="text-xs text-dim">{MODE_INFO.what}</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {data.modes.map((m) => (
            <li key={m.id}>
              <label
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${s.mode === m.id ? 'border-signal' : 'border-line'}`}
              >
                <input
                  type="radio"
                  name="llm-mode"
                  className="mt-1 size-4"
                  checked={s.mode === m.id}
                  onChange={() => void save({ mode: m.id }, `Mode « ${m.label} » appliqué.`)}
                />
                <span>
                  {m.label}
                  <span className="block text-xs text-dim">{m.summary}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={s.enabled}
            disabled={!canManage || busy}
            onChange={(e) =>
              void save(
                { enabled: e.target.checked },
                e.target.checked ? 'Modèle activé (dans la limite des fournisseurs autorisés).' : 'Modèle désactivé.',
              )
            }
          />
          Autoriser l’usage d’un modèle de langage
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={s.sendPreferences}
            disabled={!canManage || busy}
            onChange={(e) => void save({ sendPreferences: e.target.checked })}
          />
          Autoriser l’envoi des préférences de jeu (si le membre y consent aussi)
        </label>
        {canManage && (
          <div className="ml-auto flex gap-2">
            <button type="button" className="btn btn-danger min-h-11" disabled={busy} onClick={() => void stop()}>
              Arrêt général
            </button>
            {data.stopped && (
              <button type="button" className="btn min-h-11" disabled={busy} onClick={() => void resume()}>
                Lever l’arrêt
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Questions par membre et par minute" htmlFor="llm-pm">
          <NumberInput
            id="llm-pm"
            value={s.perUserPerMinute}
            min={1}
            max={60}
            disabled={!canManage || busy}
            onCommit={(v) => void save({ perUserPerMinute: v })}
          />
        </Field>
        <Field label="Questions par membre et par jour" htmlFor="llm-pd">
          <NumberInput
            id="llm-pd"
            value={s.perUserPerDay}
            min={1}
            max={1000}
            disabled={!canManage || busy}
            onCommit={(v) => void save({ perUserPerDay: v })}
          />
        </Field>
        <Field
          label="Plafond mensuel global ($)"
          htmlFor="llm-gb"
          info={{
            what: 'Dépense estimée maximale, tous fournisseurs confondus. 0 = aucune dépense.',
            recommended: '0 tant qu’aucun fournisseur payant n’est choisi.',
          }}
        >
          <NumberInput
            id="llm-gb"
            value={s.globalMonthlyBudgetMicros / 1_000_000}
            min={0}
            max={10000}
            step={0.5}
            disabled={!canManage || busy}
            onCommit={(v) => void save({ globalMonthlyBudgetMicros: toMicros(String(v)) })}
          />
        </Field>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-medium">Fournisseurs</h3>
        {data.providers
          .filter((p) => p.id !== 'simulated' || p.keyPresent)
          .map((p) => (
            <div key={p.id} className="rounded-xl border border-line p-4" data-testid={`llm-provider-${p.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{p.label}</p>
                <span
                  className={`rounded border px-1.5 py-0.5 text-xs ${p.keyPresent ? 'border-ok/50 text-ok' : 'border-line text-muted'}`}
                >
                  {p.keyPresent ? 'Clé présente' : 'Clé absente'}
                </span>
                {p.paid && <span className="rounded border border-signal/50 px-1.5 py-0.5 text-xs text-signal">Payant</span>}
                {p.circuitOpenUntil && (
                  <span className="rounded border border-signal/50 px-1.5 py-0.5 text-xs text-signal">
                    Circuit ouvert ({p.consecutiveFailures} échecs)
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-dim">{p.note}</p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                Aujourd’hui : {p.today.requests} requêtes · Mois : {p.month.requests} requêtes,{' '}
                {(p.month.tokensIn + p.month.tokensOut).toLocaleString('fr-FR')} jetons, {usd(p.month.costMicros)} estimés
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={p.settings.enabled}
                    disabled={!canManage || busy}
                    onChange={(e) => void save({ providers: { [p.id]: { enabled: e.target.checked } } })}
                  />
                  Activé
                </label>
                <Field label="Quota par jour" htmlFor={`${p.id}-d`}>
                  <NumberInput
                    id={`${p.id}-d`}
                    value={p.settings.dailyRequests}
                    min={0}
                    max={1_000_000}
                    disabled={!canManage || busy}
                    onCommit={(v) => void save({ providers: { [p.id]: { dailyRequests: v } } })}
                  />
                </Field>
                <Field label="Quota par mois" htmlFor={`${p.id}-m`}>
                  <NumberInput
                    id={`${p.id}-m`}
                    value={p.settings.monthlyRequests}
                    min={0}
                    max={30_000_000}
                    disabled={!canManage || busy}
                    onCommit={(v) => void save({ providers: { [p.id]: { monthlyRequests: v } } })}
                  />
                </Field>
                <Field label="Plafond mensuel ($)" htmlFor={`${p.id}-b`}>
                  <NumberInput
                    id={`${p.id}-b`}
                    value={p.settings.monthlyBudgetMicros / 1_000_000}
                    min={0}
                    max={10000}
                    step={0.5}
                    disabled={!canManage || busy}
                    onCommit={(v) => void save({ providers: { [p.id]: { monthlyBudgetMicros: toMicros(String(v)) } } })}
                  />
                </Field>
              </div>
              <div className="mt-2 flex flex-wrap items-start gap-4">
                <div>
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={p.settings.allowPaid}
                      disabled={!canManage || busy}
                      onChange={(e) =>
                        void save(
                          { providers: { [p.id]: { allowPaid: e.target.checked } } },
                          e.target.checked ? 'Appels payants autorisés (plafond requis).' : 'Appels payants interdits.',
                        )
                      }
                    />
                    Autoriser les appels facturés
                  </label>
                  <p className="max-w-md text-xs text-dim">{PAID_INFO.effect}</p>
                </div>
                <p className="text-xs text-muted">
                  Modèle : <span className="tabular-nums">{p.settings.model || p.presetModel}</span> · {p.host || 'aucun réseau'}
                </p>
              </div>
            </div>
          ))}
      </div>
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-1 text-xl font-medium tabular-nums">{value}</p>
    </div>
  );
}

/** Champ numérique validé à la sortie du champ (pas à chaque frappe). */
function NumberInput({
  id,
  value,
  min,
  max,
  step = 1,
  disabled,
  onCommit,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled: boolean;
  onCommit: (v: number) => void;
}) {
  const [v, setV] = useState(String(value));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resynchronise après rechargement
    setV(String(value));
  }, [value]);
  return (
    <input
      id={id}
      type="number"
      inputMode="decimal"
      className="field min-h-11 w-full lg:min-h-10"
      value={v}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = Number.parseFloat(v.replace(',', '.'));
        if (!Number.isFinite(n)) return setV(String(value));
        const c = Math.min(max, Math.max(min, n));
        if (c !== value) onCommit(c);
        else setV(String(value));
      }}
    />
  );
}
