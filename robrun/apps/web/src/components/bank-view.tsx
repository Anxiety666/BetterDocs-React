'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CategoryDto, LedgerLine, LedgerPage, TreasurySummary } from '@robrun/core';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { formatAmount } from '@/lib/money';
import { BankAdmin } from './bank-admin';
import { EntryDialog, ReviseDialog } from './bank-forms';
import { Amount } from './coin';
import { useFeedback } from './feedback';
import { NetAmount, PeriodBar, type PeriodKind } from './finance-ui';
import { Icon } from './icons';
import { BalanceChart, FlowChart, ShareBars } from './treasury-charts';
import { Empty, ErrorBox, Loading } from './ui/states';

type Summary = TreasurySummary & {
  capabilities: { canViewHistory: boolean; canCreate: boolean; canCorrect: boolean; canReconcile: boolean };
};

function Tile({
  label,
  hint,
  tone = 'border-line',
  className = '',
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  tone?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`card border px-4 py-3 ${tone} ${className}`}>
      <dt className="text-xs text-dim">{label}</dt>
      <dd className="mt-1 text-xl font-semibold">
        {children}
        {/* Le texte d'aide reste DANS le <dd> : un <dl> n'admet que dt/dd dans ses groupes (WCAG 1.3.1). */}
        {hint && <span className="mt-1 block text-xs font-normal text-dim">{hint}</span>}
      </dd>
    </div>
  );
}

export function BankView({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [period, setPeriod] = useState<PeriodKind>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [dialog, setDialog] = useState<
    null | { type: 'entry'; kind: 'INCOME' | 'EXPENSE' } | { type: 'revise'; mode: 'correct' | 'cancel'; line: LedgerLine }
  >(null);
  const [rev, setRev] = useState(0);
  const seq = useRef(0);
  const ready = period !== 'custom' || from !== '' || to !== '';

  const periodParams = useCallback(() => {
    const params = new URLSearchParams({ period });
    if (period === 'custom') {
      if (from) params.set('from', from);
      if (to) params.set('to', to);
    }
    return params;
  }, [period, from, to]);

  const load = useCallback(async () => {
    if (!ready) return;
    const mine = ++seq.current;
    const r = await api<Summary>(`/api/treasury/summary?${periodParams()}`, csrfToken);
    if (mine !== seq.current) return;
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, periodParams, ready]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, rev]);

  const canReconcile = data?.capabilities.canReconcile ?? false;
  const canCreate = data?.capabilities.canCreate ?? false;
  useEffect(() => {
    if (!data || (!canCreate && !canReconcile && !data.capabilities.canViewHistory)) return;
    void api<{ categories: CategoryDto[] }>(`/api/treasury/categories${canReconcile ? '?all=1' : ''}`, csrfToken).then((r) => {
      if (r.ok) setCategories(r.data.categories);
    });
  }, [csrfToken, data?.initialized, canCreate, canReconcile, rev, data]);

  const refresh = () => setRev((n) => n + 1);
  const s = data;
  const cap = s?.capabilities;
  const periodCard = (
    <section className="card p-3 sm:p-4" aria-label="Période analysée">
      <p className="mb-2 text-xs text-dim">Période analysée (recettes, dépenses, graphiques et historique)</p>
      <PeriodBar idPrefix="bk" period={period} from={from} to={to} onPeriod={setPeriod} onFrom={setFrom} onTo={setTo} />
    </section>
  );

  return (
    <div className="space-y-5">
      {!s && periodCard}

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!s && !error && ready && <Loading label="Calcul du solde…" />}

      {s && (
        <>
          <details className="group rounded-xl border border-line bg-panel-2/60 px-4 text-sm text-dim">
            <summary className="flex py-3 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
              <Icon name="info" className="size-4 shrink-0 text-gold" />
              <span>Comment ce solde est-il calculé ?</span>
            </summary>
            <p className="pb-4">
              Le solde est <strong className="text-fg">calculé par le site</strong> : montant déclaré à l’initialisation, plus les
              opérations saisies depuis cette date (argent rapporté et dépensé sur les fiches des joueurs, recettes et dépenses collectives,
              régularisations). Le site <strong className="text-fg">ne lit pas le jeu</strong> et ne connaît pas automatiquement l’argent
              réellement disponible : seul un rapprochement manuel du fondateur les compare.
            </p>
          </details>

          {!s.initialized ? (
            <div className="card border-gold/40 p-5">
              <h2 className="text-lg font-semibold">La caisse n’est pas encore initialisée</h2>
              <p className="mt-2 text-sm text-dim">
                Aucun solde ne peut être calculé tant que le fondateur n’a pas indiqué le montant réellement disponible en jeu à une date
                précise.
                {cap?.canReconcile ? ' Utilisez le formulaire d’initialisation ci-dessous.' : ' Demandez-lui de l’initialiser.'}
              </p>
            </div>
          ) : (
            <>
              <section
                aria-label="La caisse du clan"
                className="card grid gap-4 border-gold/40 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
              >
                <div>
                  <p className="text-sm text-dim">Solde calculé actuel de la caisse</p>
                  <p className="display mt-1 text-4xl sm:text-5xl">
                    <NetAmount value={s.balance ?? '0'} />
                  </p>
                  <p className="mt-2 text-xs text-dim">
                    Initial + opérations comptées jusqu’à maintenant. Ce n’est pas le solde réel du jeu.
                  </p>
                </div>
                {cap?.canCreate && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary" onClick={() => setDialog({ type: 'entry', kind: 'INCOME' })}>
                      <Icon name="coin" className="size-4" /> Enregistrer une recette
                    </button>
                    <button type="button" className="btn" onClick={() => setDialog({ type: 'entry', kind: 'EXPENSE' })}>
                      <Icon name="coin" className="size-4" /> Enregistrer une dépense
                    </button>
                  </div>
                )}
              </section>
              {periodCard}
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3" aria-label="Indicateurs de la période">
                <Tile
                  label="Solde initial déclaré"
                  hint={s.initialization ? `au ${formatDate(s.initialization.effectiveAt)}, par ${s.initialization.recordedBy}` : undefined}
                >
                  <Amount value={s.initialization?.amount} strong />
                </Tile>
                <Tile label="Variation de la période" hint="Recettes − dépenses ± régularisations">
                  {s.periodApplicable ? <NetAmount value={s.totals.net} /> : <span className="text-dim">—</span>}
                </Tile>
                <Tile
                  label="Total des recettes"
                  tone="!border-ok/40"
                  hint={`${s.totals.incomeCount.toLocaleString('fr-FR')} opération(s) sur la période`}
                >
                  <Amount value={s.totals.income} strong className="text-ok" />
                </Tile>
                <Tile
                  label="Total des dépenses"
                  tone="!border-crimson/40"
                  hint={`${s.totals.expenseCount.toLocaleString('fr-FR')} opération(s) sur la période`}
                >
                  <Amount value={s.totals.expense} strong className="text-signal" />
                </Tile>
                <Tile
                  label="Régularisations"
                  hint={`${s.totals.adjustmentCount.toLocaleString('fr-FR')} opération(s) issues du rapprochement`}
                >
                  <NetAmount value={s.totals.adjustmentNet} />
                </Tile>
              </dl>
              {s.periodApplicable && s.openingBalance !== null && s.closingBalance !== null && (
                <p className="text-sm text-dim">
                  Sur cette période : solde d’ouverture <strong className="text-fg">{signedText(s.openingBalance)}</strong> → solde de
                  clôture <strong className="text-fg">{signedText(s.closingBalance)}</strong>.
                </p>
              )}
              {!s.periodApplicable && (
                <p className="text-sm text-gold">
                  Cette période se termine avant l’initialisation de la caisse : aucune opération n’y est comptée.
                </p>
              )}
              {(s.excludedBeforeInitialization.contributions > 0 || s.excludedBeforeInitialization.entries > 0) && (
                <p className="text-sm text-dim">
                  <Icon name="info" className="mr-1 inline size-4 text-gold" />
                  {(s.excludedBeforeInitialization.contributions + s.excludedBeforeInitialization.entries).toLocaleString('fr-FR')}{' '}
                  opération(s) active(s) sont datées avant l’initialisation : elles restent visibles dans l’historique mais ne sont{' '}
                  <strong>pas comptées</strong> (le montant déclaré les contient déjà).
                </p>
              )}

              {s.periodApplicable && (
                <>
                  <div className="grid gap-5 lg:grid-cols-2">
                    <section className="card p-4" aria-labelledby="bk-evo">
                      <h2 id="bk-evo" className="eyebrow">
                        Évolution du solde
                      </h2>
                      <div className="mt-3">
                        <BalanceChart series={s.series} granularity={s.granularity} />
                      </div>
                    </section>
                    <section className="card p-4" aria-labelledby="bk-flow">
                      <h2 id="bk-flow" className="eyebrow">
                        Entrées et sorties
                      </h2>
                      <div className="mt-3">
                        <FlowChart series={s.series} granularity={s.granularity} />
                      </div>
                    </section>
                  </div>
                  <div className="grid gap-5 lg:grid-cols-2">
                    <section className="card p-4" aria-labelledby="bk-dep">
                      <h2 id="bk-dep" className="eyebrow">
                        Répartition des dépenses par catégorie
                      </h2>
                      <div className="mt-3">
                        <ShareBars items={s.expensesByCategory} empty="Aucune dépense sur cette période." />
                      </div>
                    </section>
                    <section className="card p-4" aria-labelledby="bk-rec">
                      <h2 id="bk-rec" className="eyebrow">
                        Origine des recettes
                      </h2>
                      <div className="mt-3">
                        <ShareBars items={s.incomesByCategory} empty="Aucune recette sur cette période." tone="bg-ok" />
                      </div>
                    </section>
                  </div>
                </>
              )}
            </>
          )}

          {cap?.canViewHistory && (
            <Ledger
              csrf={csrfToken}
              periodParams={periodParams}
              rev={rev}
              categories={categories}
              onEdit={(mode, line) => setDialog({ type: 'revise', mode, line })}
              canCorrect={cap.canCorrect}
            />
          )}
          {cap?.canReconcile && <BankAdmin csrf={csrfToken} initialized={s.initialized} onChanged={refresh} />}
        </>
      )}

      {dialog?.type === 'entry' && (
        <EntryDialog
          kind={dialog.kind}
          categories={categories}
          csrf={csrfToken}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            fb.success('Opération enregistrée.');
            refresh();
          }}
        />
      )}
      {dialog?.type === 'revise' && (
        <ReviseDialog
          mode={dialog.mode}
          line={dialog.line}
          categories={categories}
          csrf={csrfToken}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            fb.success(dialog.mode === 'cancel' ? 'Opération annulée.' : 'Opération corrigée.');
            refresh();
          }}
        />
      )}
    </div>
  );
}

function signedText(v: string): string {
  const neg = v.startsWith('-');
  return `${neg ? '−' : ''}${formatAmount(neg ? v.slice(1) : v)} pièces`;
}

// ------------------------------------------------------------------------------------------------------ historique

const SOURCES = [
  ['all', 'Toutes les sources'],
  ['collective', 'Opérations collectives'],
  ['contributions', 'Finances des joueurs'],
] as const;
const DIRECTIONS = [
  ['', 'Entrées et sorties'],
  ['IN', 'Entrées'],
  ['OUT', 'Sorties'],
] as const;
const STATUSES = [
  ['all', 'Toutes (actives et annulées)'],
  ['active', 'Actives'],
  ['cancelled', 'Annulées'],
] as const;

function Ledger({
  csrf,
  periodParams,
  rev,
  categories,
  canCorrect,
  onEdit,
}: {
  csrf: string;
  periodParams: () => URLSearchParams;
  rev: number;
  categories: CategoryDto[];
  canCorrect: boolean;
  onEdit: (mode: 'correct' | 'cancel', line: LedgerLine) => void;
}) {
  const [source, setSource] = useState<(typeof SOURCES)[number][0]>('all');
  const [direction, setDirection] = useState('');
  const [status, setStatus] = useState<(typeof STATUSES)[number][0]>('all');
  const [categoryId, setCategoryId] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LedgerPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setQLive(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const key = periodParams().toString();
  useEffect(() => {
    const mine = ++seq.current;
    const params = new URLSearchParams(key);
    params.set('source', source);
    params.set('status', status);
    params.set('page', String(page));
    params.set('pageSize', '25');
    if (direction) params.set('direction', direction);
    if (categoryId) params.set('categoryId', categoryId);
    if (qLive) params.set('q', qLive);
    void api<LedgerPage>(`/api/treasury/ledger?${params}`, csrf).then((r) => {
      if (mine !== seq.current) return;
      if (r.ok) {
        setError(null);
        setData(r.data);
      } else setError(r.message);
    });
  }, [csrf, key, source, direction, status, categoryId, qLive, page, rev]);

  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <section aria-labelledby="bk-hist" className="space-y-3">
      <h2 id="bk-hist" className="eyebrow">
        Historique chronologique
      </h2>
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor="bk-q" className="label">
            Rechercher
          </label>
          <input
            id="bk-q"
            type="search"
            className="input"
            maxLength={64}
            placeholder="Description, catégorie, auteur, joueur…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="bk-source" className="label">
            Source
          </label>
          <select id="bk-source" className="input" value={source} onChange={(e) => reset(setSource)(e.target.value as typeof source)}>
            {SOURCES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bk-dir" className="label">
            Sens
          </label>
          <select id="bk-dir" className="input" value={direction} onChange={(e) => reset(setDirection)(e.target.value)}>
            {DIRECTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bk-cat" className="label">
            Catégorie
          </label>
          <select id="bk-cat" className="input" value={categoryId} onChange={(e) => reset(setCategoryId)(e.target.value)}>
            <option value="">Toutes</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.direction === 'IN' ? ' (recette)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="bk-status" className="label">
            État
          </label>
          <select id="bk-status" className="input" value={status} onChange={(e) => reset(setStatus)(e.target.value as typeof status)}>
            {STATUSES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error} />}
      {!data && !error && <Loading label="Chargement de l’historique…" />}
      {data?.lines.length === 0 && <Empty>Aucune opération ne correspond à ces filtres.</Empty>}
      {data && data.lines.length > 0 && (
        <>
          <ul className="space-y-2" aria-label="Opérations de la caisse">
            {data.lines.map((l) => (
              <LedgerRow key={l.key} line={l} canCorrect={canCorrect} onEdit={onEdit} />
            ))}
          </ul>
          <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination de l’historique">
            <span className="text-dim">
              {data.total.toLocaleString('fr-FR')} opération(s) — page {data.page}
              {data.truncated ? ' (fenêtre limitée : affinez les filtres)' : ''}
            </span>
            <span className="flex gap-2">
              <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Précédent
              </button>
              <button type="button" className="btn" disabled={!data.hasMore} onClick={() => setPage((p) => p + 1)}>
                Suivant
              </button>
            </span>
          </nav>
        </>
      )}
    </section>
  );
}

function LedgerRow({
  line: l,
  canCorrect,
  onEdit,
}: {
  line: LedgerLine;
  canCorrect: boolean;
  onEdit: (mode: 'correct' | 'cancel', line: LedgerLine) => void;
}) {
  const dim = l.status === 'CANCELLED' || !l.counted;
  return (
    <li className={`card flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:p-4 ${dim ? 'opacity-75' : ''}`}>
      <div className="min-w-0 space-y-1">
        <p className="break-words font-semibold">
          <span className={l.direction === 'IN' ? 'text-ok' : 'text-signal'} aria-hidden="true">
            {l.direction === 'IN' ? '▲ ' : '▼ '}
          </span>
          <span className="sr-only">{l.direction === 'IN' ? 'Entrée : ' : 'Sortie : '}</span>
          {l.label}
        </p>
        <p className="text-xs text-dim">
          {formatDate(l.occurredAt)}
          {l.recordedBy ? ` · par ${l.recordedBy}` : ''}
          {l.channel === 'discord' ? ' · via Discord' : ''}
          {l.categoryName && l.source === 'collective' ? ` · ${l.categoryName}` : ''}
        </p>
        {l.comment && <p className="break-words text-sm text-dim">{l.comment}</p>}
        <p className="flex flex-wrap gap-1.5 text-xs">
          {l.source === 'contribution' && (
            <span className="rounded-full border border-line px-2 py-0.5 text-dim">Finances des joueurs</span>
          )}
          {l.kind === 'adjustment' && <span className="rounded-full border border-gold/40 px-2 py-0.5 text-gold">Régularisation</span>}
          {l.status === 'CANCELLED' && <span className="rounded-full border border-crimson/40 px-2 py-0.5 text-signal">Annulée</span>}
          {l.status === 'ACTIVE' && !l.counted && (
            <span className="rounded-full border border-gold/40 px-2 py-0.5 text-gold">Avant l’initialisation : non comptée</span>
          )}
          {l.amount !== l.originalAmount && (
            <span className="rounded-full border border-line px-2 py-0.5 text-dim">
              Corrigée (initial {formatAmount(l.originalAmount)})
            </span>
          )}
        </p>
      </div>
      <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
        <span className={l.status === 'CANCELLED' ? 'line-through' : ''}>
          <NetAmount value={`${l.direction === 'OUT' ? '-' : ''}${l.amount}`} />
        </span>
        {canCorrect && l.editable && (
          <span className="flex gap-2">
            <button type="button" className="btn !px-2.5 !py-1 text-xs" onClick={() => onEdit('correct', l)}>
              Corriger
            </button>
            <button type="button" className="btn !px-2.5 !py-1 text-xs" onClick={() => onEdit('cancel', l)}>
              Annuler
            </button>
          </span>
        )}
      </div>
    </li>
  );
}
