'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { KIND_LABELS_FR } from '@robrun/core/src/knowledge/constants';
import { ErrorBox, Loading } from '../ui/states';

interface Settings {
  siteEnabled: boolean;
  discordEnabled: boolean;
  perMinute: number;
  perDay: number;
  logUnanswered: boolean;
}
interface Stats {
  days: number;
  total: number;
  byStatus: Record<string, number>;
  byChannel: Record<string, number>;
  byIntent: { intent: string; count: number }[];
  noAnswerRate: number | null;
  meanLatencyMs: number | null;
  p95LatencyMs: number | null;
  feedbackOpen: number;
  feedbackTotal: number;
}
interface Unanswered {
  question: string;
  count: number;
  status: string;
  intent: string;
  lastAt: string;
}
interface Coverage {
  kind: string;
  published: number;
  toConfirm: number;
  outdated: number;
  withoutSummary: number;
}
interface KnowledgeDiag {
  state: 'EMPTY' | 'NO_INDEX' | 'NO_GAME_DATA' | 'OK' | 'SEARCH_ERROR';
  published: number;
  drafts: number;
  chunks: number;
  relations: number;
  byKind: Record<string, number>;
  lastImportAt: string | null;
  lastImportMetaforge: string | null;
  lastMetaforgeOkAt: string | null;
  search: { ok: boolean; hits: number; trigramExtension: boolean | null; error?: string };
  messages: string[];
}
interface Overview {
  knowledge: KnowledgeDiag;
  settings: Settings;
  stats: Stats;
  unanswered: Unanswered[];
  coverage: Coverage[];
  limits: { perMinute: { min: number; max: number }; perDay: { min: number; max: number } };
  canManage: boolean;
  engine: { id: string };
  semantic?: {
    enabled: boolean;
    model: string;
    embeddedPassages: number;
    state: string;
    requests: number;
    cacheHits: number;
    failures: number;
    lastError: string | null;
  };
}
interface TestResult {
  answer: {
    status: string;
    intent: string;
    title: string;
    summary: string;
    confidence: string;
    sources: { slug: string; title: string; reliabilityLabel: string }[];
    warnings: string[];
  };
  latencyMs: number;
}

const field = 'min-h-11 w-full card px-3 text-sm text-fg lg:min-h-10';
const STATUS_FR: Record<string, string> = {
  ANSWER: 'Répondu',
  CLARIFY: 'Précision demandée',
  NO_ANSWER: 'Sans réponse fiable',
  LIMITED: 'Refusé (limite ou arrêt)',
};
const STATE_FR: Record<KnowledgeDiag['state'], string> = {
  OK: 'Base de connaissances opérationnelle',
  EMPTY: 'Base de connaissances vide',
  NO_INDEX: 'Index de recherche vide',
  NO_GAME_DATA: 'Données de jeu manquantes (contenu rédigé seul)',
  SEARCH_ERROR: 'Recherche en erreur',
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }) : 'jamais');
const CONF_FR: Record<string, string> = { HIGH: 'élevée', MEDIUM: 'moyenne', LOW: 'faible' };
const fmt = (n: number | null, unit = '') => (n === null ? '—' : `${n.toLocaleString('fr-FR')}${unit}`);

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-1 text-2xl font-medium tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-fg-muted">{hint}</p> : null}
    </div>
  );
}

/**
 * Administration de ZOBIUM INTELLIGENCE : réglages (activer/désactiver, limites), statistiques, questions sans réponse, couverture de
 * l'encyclopédie et test manuel. Lecture/test : « modifier l'encyclopédie » ; réglages : « administrer l'encyclopédie » (contrôlé côté serveur).
 * Aucune identité de membre n'apparaît : le journal ne contient que des questions nettoyées, sans auteur.
 */
export function AssistantAdmin({ csrfToken }: { csrfToken: string }) {
  const [days, setDays] = useState<7 | 30>(7);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [result, setResult] = useState<TestResult | null>(null);

  const load = useCallback(async () => {
    const r = await api<Overview>(`/api/admin/assistant/overview?days=${days}`, csrfToken);
    if (r.ok) {
      setData(r.data);
      setDraft((d) => d ?? r.data.settings);
      setError(null);
    } else setError(r.message);
  }, [csrfToken, days]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial (même convention que wiki-admin)
    void load();
  }, [load]);

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setSaved(false);
    const r = await api<{ settings: Settings }>('/api/admin/assistant/settings', csrfToken, { method: 'PUT', json: draft });
    setBusy(false);
    if (r.ok) {
      setDraft(r.data.settings);
      setSaved(true);
      await load();
    } else setError(r.message);
  };
  const reimport = async () => {
    setBusy(true);
    const r = await api<unknown>('/api/admin/wiki/import', csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (!r.ok) setError(r.message);
    await load();
  };
  const test = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api<TestResult>('/api/admin/assistant/test', csrfToken, { method: 'POST', json: { question: q } });
    setBusy(false);
    if (r.ok) {
      setResult(r.data);
      setError(null);
    } else setError(r.message);
  };

  return (
    <section aria-labelledby="zi-admin" className="mt-8 space-y-6">
      <div>
        <h2 id="zi-admin" className="text-lg font-medium">
          ZOBIUM INTELLIGENCE : administration
        </h2>
        <p className="mt-1 text-sm text-fg-muted">
          Assistant à règles, sans modèle de langage. Le journal ne contient aucun nom de membre ; le texte d’une question n’est gardé, 30
          jours, que si l’assistant n’a pas pu répondre de façon fiable.
        </p>
      </div>
      {data ? (
        <div
          role="status"
          className={`rounded-xl border p-4 ${data.knowledge.state === 'OK' ? 'border-line bg-panel' : 'border-danger/50 bg-panel'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-medium">{STATE_FR[data.knowledge.state]}</h3>
            {data.canManage ? (
              <button type="button" className="btn min-h-11 lg:min-h-9" disabled={busy} onClick={() => void reimport()}>
                {busy ? 'Import en cours…' : 'Initialiser / mettre à jour'}
              </button>
            ) : null}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-fg-muted">Fiches publiées</dt>
              <dd className="tabular-nums">{data.knowledge.published.toLocaleString('fr-FR')}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Passages indexés</dt>
              <dd className="tabular-nums">{data.knowledge.chunks.toLocaleString('fr-FR')}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Dernier import</dt>
              <dd>{when(data.knowledge.lastImportAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Dernier import MetaForge réussi</dt>
              <dd>{when(data.knowledge.lastMetaforgeOkAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Moteur de recherche</dt>
              <dd>{data.knowledge.search.ok ? `opérationnel (${data.knowledge.search.hits} résultat de test)` : 'en erreur'}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Tolérance aux fautes (pg_trgm)</dt>
              <dd>
                {data.knowledge.search.trigramExtension === null
                  ? 'inconnue'
                  : data.knowledge.search.trigramExtension
                    ? 'active'
                    : 'absente'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Brouillons / archives</dt>
              <dd className="tabular-nums">{data.knowledge.drafts}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-muted">Moteur</dt>
              <dd>{data.engine.id}</dd>
            </div>
            {data.semantic ? (
              <div>
                <dt className="text-xs text-fg-muted">Second avis sémantique</dt>
                <dd>
                  {data.semantic.enabled ? `actif (${data.semantic.state})` : 'désactivé (moteur à règles seul)'}
                  {' · '}
                  <span className="tabular-nums">{data.semantic.embeddedPassages}</span> passages vectorisés
                  {data.semantic.enabled
                    ? ` · ${data.semantic.requests} requêtes, ${data.semantic.cacheHits} en cache, ${data.semantic.failures} échecs`
                    : ''}
                </dd>
              </div>
            ) : null}
          </dl>
          {data.knowledge.messages.length > 0 ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-fg-muted">
              {data.knowledge.messages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
          <p className="mt-3 text-xs text-fg-muted">
            L’initialisation est automatique (au démarrage du bot, puis toutes les 6 heures, et dès qu’une question arrive sur une base
            vide) ; elle est idempotente et ne supprime rien.
          </p>
        </div>
      ) : null}

      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && draft ? (
        <>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-medium">Statistiques</h3>
              <div className="flex gap-2" role="group" aria-label="Période">
                {([7, 30] as const).map((d) => (
                  <button key={d} type="button" className="btn" aria-pressed={days === d} onClick={() => setDays(d)}>
                    {d} jours
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile
                label="Questions"
                value={fmt(data.stats.total)}
                hint={`Site ${data.stats.byChannel.WEB ?? 0} · Discord ${data.stats.byChannel.DISCORD ?? 0}`}
              />
              <Tile
                label="Sans réponse fiable"
                value={fmt(data.stats.noAnswerRate, ' %')}
                hint={`${data.stats.byStatus.NO_ANSWER ?? 0} questions`}
              />
              <Tile
                label="Temps de réponse"
                value={fmt(data.stats.meanLatencyMs, ' ms')}
                hint={`95e centile : ${fmt(data.stats.p95LatencyMs, ' ms')}`}
              />
              <Tile
                label="Signalements"
                value={fmt(data.stats.feedbackOpen)}
                hint={`en attente · ${data.stats.feedbackTotal} sur la période`}
              />
            </div>
            {data.stats.byIntent.length > 0 ? (
              <p className="text-sm text-fg-muted">
                Sujets les plus demandés : {data.stats.byIntent.map((i) => `${i.intent.toLowerCase()} (${i.count})`).join(', ')}
              </p>
            ) : null}
          </div>

          <div className="space-y-3 card p-4">
            <h3 className="text-base font-medium">Réglages</h3>
            {!data.canManage ? <p className="text-sm text-fg-muted">Modification réservée aux administrateurs de l’encyclopédie.</p> : null}
            <fieldset disabled={!data.canManage || busy} className="grid gap-3 sm:grid-cols-2">
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={draft.siteEnabled}
                  onChange={(e) => setDraft({ ...draft, siteEnabled: e.target.checked })}
                />
                Assistant actif sur le site
              </label>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={draft.discordEnabled}
                  onChange={(e) => setDraft({ ...draft, discordEnabled: e.target.checked })}
                />
                Assistant actif sur Discord
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted">Questions par minute et par membre</span>
                <input
                  className={field}
                  type="number"
                  inputMode="numeric"
                  min={data.limits.perMinute.min}
                  max={data.limits.perMinute.max}
                  value={draft.perMinute}
                  onChange={(e) => setDraft({ ...draft, perMinute: Number(e.target.value) })}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted">Questions par jour et par membre</span>
                <input
                  className={field}
                  type="number"
                  inputMode="numeric"
                  min={data.limits.perDay.min}
                  max={data.limits.perDay.max}
                  value={draft.perDay}
                  onChange={(e) => setDraft({ ...draft, perDay: Number(e.target.value) })}
                />
              </label>
              <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  checked={draft.logUnanswered}
                  onChange={(e) => setDraft({ ...draft, logUnanswered: e.target.checked })}
                />
                Conserver le texte des questions restées sans réponse fiable (30 jours, sans auteur)
              </label>
            </fieldset>
            {data.canManage ? (
              <div className="flex items-center gap-3">
                <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
                  Enregistrer les réglages
                </button>
                {saved ? <span className="text-sm text-fg-muted">Enregistré.</span> : null}
              </div>
            ) : null}
            <p className="text-xs text-fg-muted">
              Les commandes Discord de l’assistant s’activent, se restreignent et se réservent à des rôles depuis la page des commandes
              Discord.
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-medium">Questions restées sans réponse fiable</h3>
            {data.unanswered.length === 0 ? (
              <p className="text-sm text-fg-muted">Aucune question en attente sur la période.</p>
            ) : (
              <ul className="space-y-2">
                {data.unanswered.map((u) => (
                  <li key={u.question} className="flex flex-wrap items-baseline justify-between gap-2 card p-3 text-sm">
                    <span>{u.question}</span>
                    <span className="text-xs text-fg-muted tabular-nums">
                      {u.count} × · {STATUS_FR[u.status] ?? u.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-medium">Couverture de l’encyclopédie</h3>
            <p className="text-sm text-fg-muted">Les types les moins documentés sont en tête : ce sont les premiers à enrichir.</p>
            <div
              tabIndex={0}
              role="region"
              aria-label="Couverture de l’encyclopédie"
              className="overflow-x-auto rounded-xl border border-line"
            >
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-xs text-fg-muted">
                  <tr>
                    <th className="p-3 font-normal">Type de fiche</th>
                    <th className="p-3 text-right font-normal">Publiées</th>
                    <th className="p-3 text-right font-normal">À confirmer</th>
                    <th className="p-3 text-right font-normal">Périmées</th>
                    <th className="p-3 text-right font-normal">Sans résumé</th>
                  </tr>
                </thead>
                <tbody>
                  {data.coverage.map((c) => (
                    <tr key={c.kind} className="border-t border-line tabular-nums">
                      <td className="p-3">{(KIND_LABELS_FR as Record<string, string | undefined>)[c.kind] ?? c.kind}</td>
                      <td className="p-3 text-right">{c.published}</td>
                      <td className="p-3 text-right">{c.toConfirm}</td>
                      <td className="p-3 text-right">{c.outdated}</td>
                      <td className="p-3 text-right">{c.withoutSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={(e) => void test(e)} className="space-y-3 card p-4">
            <h3 className="text-base font-medium">Tester une réponse</h3>
            <p className="text-sm text-fg-muted">Pose la question comme un membre. Rien n’est enregistré dans une conversation.</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className={field}
                value={q}
                maxLength={400}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Ex. Quelle arme avec 15 000 $ ?"
                aria-label="Question de test"
              />
              <button className="btn" type="submit" disabled={busy || q.trim().length < 2}>
                Tester
              </button>
            </div>
            {result ? (
              <div className="space-y-2 rounded-lg border border-line p-3 text-sm">
                <p className="font-medium">{result.answer.title}</p>
                <p className="text-xs text-fg-muted">
                  {STATUS_FR[result.answer.status] ?? result.answer.status} · intention {result.answer.intent.toLowerCase()} · confiance{' '}
                  {CONF_FR[result.answer.confidence] ?? result.answer.confidence} · {result.latencyMs} ms
                </p>
                <p>{result.answer.summary.slice(0, 600)}</p>
                {result.answer.warnings.map((w) => (
                  <p key={w} className="text-xs text-fg-muted">
                    Attention : {w}
                  </p>
                ))}
                {result.answer.sources.length > 0 ? (
                  <ul className="flex flex-wrap gap-2 text-xs">
                    {result.answer.sources.map((s) => (
                      <li key={s.slug}>
                        <Link className="underline" href={`/encyclopedie/${s.slug}`}>
                          {s.title}
                        </Link>{' '}
                        <span className="text-fg-muted">({s.reliabilityLabel})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-fg-muted">Aucune source : une fiche manque probablement sur ce sujet.</p>
                )}
              </div>
            ) : null}
          </form>
        </>
      ) : null}
    </section>
  );
}
