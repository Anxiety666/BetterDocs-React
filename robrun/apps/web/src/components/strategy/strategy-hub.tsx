'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  EXPERIENCE,
  STYLES,
  STYLE_LABELS,
  compareActivities,
  compareVehicles,
  compareWeapons,
  fmtMoney,
  placesDirectory,
  planHeist,
  planLoadout,
  planProgression,
  simulateWipeStart,
  type ActivityInput,
  type Experience,
  type PlayStyle,
} from '@robrun/core/src/strategy/calculators';
import type { StrategyData } from '@robrun/core/src/strategy/types';
import { Bars, Field, NumberInput, Notes, Stat, ToolHeader, Warn, parseAmount } from './ui';

const TABS = [
  ['armes', 'Armes'],
  ['vehicules', 'Véhicules'],
  ['rentabilite', 'Rentabilité'],
  ['braquage', 'Braquage'],
  ['equipement', 'Équipement'],
  ['progression', 'Progression'],
  ['wipe', 'Début de Wipe'],
  ['lieux', 'Lieux'],
] as const;
type Tab = (typeof TABS)[number][0];

const EXPERIENCE_LABELS: Record<Experience, string> = { debutant: 'Débutant', intermediaire: 'Intermédiaire', expert: 'Expert' };
const STORAGE_KEY = 'robrun.strategy.equipement.v1';

export interface StrategyInitial {
  tab?: string | undefined;
  budget?: string | undefined;
  style?: string | undefined;
}

export function StrategyHub({
  data,
  canPlanOperation,
  initial,
}: {
  data: StrategyData;
  canPlanOperation: boolean;
  initial?: StrategyInitial;
}) {
  const [tab, setTab] = useState<Tab>(TABS.find(([id]) => id === initial?.tab)?.[0] ?? 'armes');
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Outils de stratégie" className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm lg:min-h-9 ${tab === id ? 'border-fg bg-surface text-fg' : 'border-line text-dim hover:text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-5">
        {tab === 'armes' && <WeaponsPanel data={data} />}
        {tab === 'vehicules' && <VehiclesPanel data={data} />}
        {tab === 'rentabilite' && <ProfitPanel />}
        {tab === 'braquage' && <HeistPanel data={data} canPlanOperation={canPlanOperation} />}
        {tab === 'equipement' && <LoadoutPanel data={data} initial={initial} />}
        {tab === 'progression' && <ProgressionPanel data={data} />}
        {tab === 'wipe' && <WipePanel data={data} />}
        {tab === 'lieux' && <PlacesPanel data={data} />}
      </section>
      <p className="text-xs text-muted">
        Données : fiches publiées de l’
        <Link href="/encyclopedie" className="underline">
          encyclopédie
        </Link>{' '}
        (MetaForge et sources recoupées). Aucune donnée du clan n’est utilisée ni envoyée ; les calculs se font dans votre navigateur.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- armes

function WeaponsPanel({ data }: { data: StrategyData }) {
  const [budget, setBudget] = useState('');
  const [type, setType] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const types = useMemo(() => [...new Set(data.weapons.map((w) => w.type).filter((t): t is string => t !== null))].sort(), [data.weapons]);
  const cmp = useMemo(
    () => compareWeapons(data.weapons, { budget: parseAmount(budget), type: type || undefined, slugs: picked.length ? picked : undefined }),
    [data.weapons, budget, type, picked],
  );
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((s) => s !== slug) : [...p, slug].slice(-8)));
  return (
    <>
      <ToolHeader
        title="Comparateur d’armes"
        text="Classement par dégâts soutenus (rechargement compris). Cochez jusqu’à 8 armes pour les isoler. Une statistique absente de la fiche n’est jamais estimée."
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="w-budget" label="Budget maximum ($)" hint="Vide = sans limite">
          <NumberInput id="w-budget" value={budget} onChange={setBudget} step={1000} />
        </Field>
        <Field id="w-type" label="Type">
          <select id="w-type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tous</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {data.weapons.find((w) => w.type === t)?.typeFr ?? t}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex items-end">
          <button type="button" className="btn" onClick={() => setPicked([])} disabled={!picked.length}>
            Tout afficher ({picked.length} choisie{picked.length > 1 ? 's' : ''})
          </button>
        </div>
      </div>
      {cmp.excludedByBudget > 0 && <p className="text-sm text-dim">{cmp.excludedByBudget} arme(s) hors budget masquée(s).</p>}
      {cmp.recommendations.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cmp.recommendations.map((r) => (
            <div key={r.style} className="rounded-xl border border-line bg-panel px-4 py-3">
              <p className="text-xs text-muted">{STYLE_LABELS[r.style]}</p>
              <p className="mt-1 text-fg">{r.name}</p>
              <p className="mt-1 text-xs text-dim">{r.why}</p>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Bars
          title="DPS théorique (tir continu)"
          unit="dps"
          rows={[...cmp.rows]
            .sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1))
            .slice(0, 12)
            .map((r) => ({ key: r.slug, label: r.name, value: r.dps }))}
          highlight={[...cmp.rows].sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1))[0]?.slug}
        />
        <Bars
          title="Dégâts soutenus par 1 000 $"
          unit="/1000 $"
          rows={[...cmp.rows]
            .sort((a, b) => (b.valuePerK ?? -1) - (a.valuePerK ?? -1))
            .slice(0, 12)
            .map((r) => ({ key: r.slug, label: r.name, value: r.valuePerK }))}
        />
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[46rem] text-left text-sm">
          <caption className="sr-only">Comparaison des armes</caption>
          <thead className="bg-panel-3 text-xs text-muted">
            <tr>
              <th scope="col" className="sticky left-0 bg-panel-3 px-3 py-2">
                Arme
              </th>
              {['Achat', 'Déblocage', 'Dégâts/tir', 'Cadence', 'DPS', 'Soutenu', 'Portée', 'Chargeur'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 text-right font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cmp.rows.map((r) => (
              <tr key={r.slug} className="border-t border-line">
                <th scope="row" className="sticky left-0 bg-panel px-3 py-2 font-normal text-fg">
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={picked.includes(r.slug)}
                      onChange={() => toggle(r.slug)}
                      aria-label={`Isoler ${r.name}`}
                    />
                    <Link href={`/encyclopedie/${r.slug}`} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                      {r.name}
                    </Link>
                  </label>
                </th>
                {[
                  r.buy !== null ? fmtMoney(r.buy) : null,
                  r.unlock !== null ? fmtMoney(r.unlock) : null,
                  r.perShot,
                  r.fireRate !== null ? `${Math.round(r.fireRate * 10) / 10}/s` : null,
                  r.dps !== null ? Math.round(r.dps * 10) / 10 : null,
                  r.sustained !== null ? Math.round(r.sustained * 10) / 10 : null,
                  r.range,
                  r.magazine,
                ].map((v, i) => (
                  <td key={i} className="px-3 py-2 text-right tabular-nums text-dim">
                    {v ?? <span title="Non documenté">n.d.</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cmp.incomplete.length > 0 && (
        <details className="rounded-xl border border-line bg-panel px-4 py-3 text-sm text-dim">
          <summary className="flex min-h-11 cursor-pointer items-center text-fg">
            Statistiques manquantes ({cmp.incomplete.length} armes)
          </summary>
          <ul className="mt-2 space-y-1">
            {cmp.incomplete.map((i) => (
              <li key={i.slug}>
                {i.name} : {i.missing.join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
      <Notes items={cmp.assumptions} />
    </>
  );
}

// ---------------------------------------------------------------- véhicules

function VehiclesPanel({ data }: { data: StrategyData }) {
  const [budget, setBudget] = useState('');
  const cmp = useMemo(() => compareVehicles(data.vehicles, { budget: parseAmount(budget) }), [data.vehicles, budget]);
  return (
    <>
      <ToolHeader
        title="Comparateur de véhicules"
        text="Prix, revente et coût de première acquisition. La vitesse et la capacité ne sont pas publiées par les sources : elles ne sont pas affichées."
      />
      <div className="max-w-xs">
        <Field id="v-budget" label="Budget maximum ($)" hint="Vide = sans limite">
          <NumberInput id="v-budget" value={budget} onChange={setBudget} step={1000} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label="Moins cher à l’achat" value={cmp.cheapest ?? 'n.d.'} />
        <Stat label="Meilleure revente (perte la plus faible)" value={cmp.bestResale ?? 'n.d.'} />
      </div>
      <Bars
        title="Perte à la revente"
        unit="$"
        rows={cmp.rows.map((r) => ({ key: r.slug, label: r.name, value: r.resaleLoss }))}
        highlight={cmp.rows.find((r) => r.name === cmp.bestResale)?.slug}
      />
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">Comparaison des véhicules</caption>
          <thead className="bg-panel-3 text-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-2">
                Véhicule
              </th>
              {['Achat', 'Revente', 'Perte', 'Déblocage', '1re acquisition'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 text-right font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cmp.rows.map((r) => (
              <tr key={r.slug} className="border-t border-line">
                <th scope="row" className="px-3 py-2 font-normal text-fg">
                  <Link href={`/encyclopedie/${r.slug}`} className="hover:underline">
                    {r.name}
                  </Link>
                </th>
                {[r.buy, r.sell, r.resaleLoss, r.unlock, r.firstCost].map((v, i) => (
                  <td key={i} className="px-3 py-2 text-right tabular-nums text-dim">
                    {v !== null ? fmtMoney(v) : 'n.d.'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Notes title="Hypothèses et limites" items={[...cmp.assumptions, ...cmp.notDocumented]} />
    </>
  );
}

// ---------------------------------------------------------------- rentabilité

interface ActivityDraft {
  name: string;
  investment: string;
  expenses: string;
  revenue: string;
  duration: string;
  participants: string;
}
const newActivity = (n: number): ActivityDraft => ({
  name: `Activité ${n}`,
  investment: '0',
  expenses: '0',
  revenue: '0',
  duration: '30',
  participants: '1',
});

function ProfitPanel() {
  const [list, setList] = useState<ActivityDraft[]>([newActivity(1), newActivity(2)]);
  const inputs: ActivityInput[] = list.map((a) => ({
    name: a.name.trim() || 'Sans nom',
    investment: parseAmount(a.investment) ?? 0,
    expenses: parseAmount(a.expenses) ?? 0,
    revenue: parseAmount(a.revenue) ?? 0,
    durationMin: parseAmount(a.duration) ?? 0,
    participants: parseAmount(a.participants) ?? 1,
  }));
  const res = compareActivities(inputs);
  const set = (i: number, k: keyof ActivityDraft, v: string) => setList((l) => l.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  return (
    <>
      <ToolHeader
        title="Calculateur de rentabilité"
        text="Comparez plusieurs activités. Les revenus et dépenses sont vos estimations (aucun taux de gain n’est inventé) : le résultat n’engage rien."
      />
      <div className="space-y-4">
        {list.map((a, i) => (
          <fieldset key={i} className="rounded-xl border border-line bg-panel p-4">
            <legend className="px-1 text-sm text-dim">Activité {i + 1}</legend>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              <div className="col-span-2 lg:col-span-1">
                <Field id={`a-name-${i}`} label="Nom">
                  <input
                    id={`a-name-${i}`}
                    className="input"
                    maxLength={40}
                    value={a.name}
                    onChange={(e) => set(i, 'name', e.target.value)}
                  />
                </Field>
              </div>
              <Field id={`a-inv-${i}`} label="Investissement ($)">
                <NumberInput id={`a-inv-${i}`} value={a.investment} onChange={(v) => set(i, 'investment', v)} step={100} />
              </Field>
              <Field id={`a-exp-${i}`} label="Dépenses / sortie ($)">
                <NumberInput id={`a-exp-${i}`} value={a.expenses} onChange={(v) => set(i, 'expenses', v)} step={100} />
              </Field>
              <Field id={`a-rev-${i}`} label="Revenu / sortie ($)">
                <NumberInput id={`a-rev-${i}`} value={a.revenue} onChange={(v) => set(i, 'revenue', v)} step={100} />
              </Field>
              <Field id={`a-dur-${i}`} label="Durée (min)">
                <NumberInput id={`a-dur-${i}`} value={a.duration} onChange={(v) => set(i, 'duration', v)} />
              </Field>
              <Field id={`a-par-${i}`} label="Participants">
                <NumberInput id={`a-par-${i}`} value={a.participants} onChange={(v) => set(i, 'participants', v)} max={20} />
              </Field>
            </div>
            {list.length > 1 && (
              <button type="button" className="btn mt-3" onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
                Retirer cette activité
              </button>
            )}
          </fieldset>
        ))}
        {list.length < 6 && (
          <button type="button" className="btn" onClick={() => setList((l) => [...l, newActivity(l.length + 1)])}>
            Ajouter une activité
          </button>
        )}
      </div>
      <Bars
        title="Rentabilité horaire"
        unit="$/h"
        rows={res.results.map((r, i) => ({ key: String(i), label: r.name, value: r.hourly }))}
        highlight={String(res.results.findIndex((r) => r.name === res.bestHourly))}
      />
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">Résultats de rentabilité</caption>
          <thead className="bg-panel-3 text-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-2">
                Activité
              </th>
              {['Net / sortie', 'Par heure', 'Remboursée après', 'Part par participant'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 text-right font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {res.results.map((r, i) => (
              <tr key={i} className="border-t border-line align-top">
                <th scope="row" className="px-3 py-2 font-normal text-fg">
                  {r.name}
                  {r.issues.map((s) => (
                    <span key={s} className="block text-xs text-dim">
                      {s}
                    </span>
                  ))}
                </th>
                <td className="px-3 py-2 text-right tabular-nums text-dim">{fmtMoney(r.netPerRun)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-dim">{r.hourly !== null ? fmtMoney(r.hourly) : 'n.d.'}</td>
                <td className="px-3 py-2 text-right tabular-nums text-dim">
                  {r.paybackRuns === null ? (inputs[i]?.investment ? 'jamais' : 'immédiat') : `${r.paybackRuns} sortie(s)`}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-dim">{r.perParticipant.map((p) => fmtMoney(p)).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Notes items={res.assumptions} />
    </>
  );
}

// ---------------------------------------------------------------- braquage

function HeistPanel({ data, canPlanOperation }: { data: StrategyData; canPlanOperation: boolean }) {
  const [slug, setSlug] = useState(data.heists[0]?.slug ?? '');
  const [players, setPlayers] = useState('2');
  const [budget, setBudget] = useState('');
  const heist = data.heists.find((h) => h.slug === slug);
  if (!heist) return <p className="text-sm text-dim">Aucun braquage documenté dans l’encyclopédie pour l’instant.</p>;
  const plan = planHeist(heist, { players: parseAmount(players) ?? 1, budget: parseAmount(budget) });
  const details = [
    'Préparation issue de ZOBIUM STRATEGY (données de l’encyclopédie, à vérifier en jeu).',
    ...plan.checklist.map((c) => `- ${c}`),
    ...plan.responsibilities.map((r) => `Joueur ${r.player} : ${r.task}`),
  ].join('\n');
  const opHref = `/admin/operations?${new URLSearchParams({ titre: `Braquage : ${heist.name}`.slice(0, 120), objectif: `Réussir « ${heist.name} »`.slice(0, 400), details: details.slice(0, 3000) }).toString()}`;
  return (
    <>
      <ToolHeader
        title="Planificateur de braquage"
        text="Checklist, budget, répartition des rôles et mises en garde à partir de la fiche du braquage. Rien n’est créé dans le clan sans votre validation."
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="h-sel" label="Braquage">
          <select id="h-sel" className="input" value={slug} onChange={(e) => setSlug(e.target.value)}>
            {data.heists.map((h) => (
              <option key={h.slug} value={h.slug}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="h-players" label="Joueurs (1 à 8)">
          <NumberInput id="h-players" value={players} onChange={setPlayers} max={8} />
        </Field>
        <Field id="h-budget" label="Budget matériel ($)" hint="Vide = sans limite">
          <NumberInput id="h-budget" value={budget} onChange={setBudget} step={1000} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Difficulté" value={plan.difficulty} />
        <Stat
          label="Matériel à acheter"
          value={fmtMoney(plan.gearCost)}
          sub={plan.withinBudget === false ? 'Au-dessus du budget' : undefined}
        />
        <Stat
          label="Butin estimé"
          value={plan.estimatedLoot !== null ? fmtMoney(plan.estimatedLoot) : 'n.d.'}
          sub={plan.net !== null ? `Net ${fmtMoney(plan.net)}` : undefined}
        />
        <Stat label="Par joueur" value={plan.perPlayer !== null ? fmtMoney(plan.perPlayer) : 'n.d.'} sub={`${plan.players} joueur(s)`} />
      </div>
      {plan.unconfirmed && <Warn items={['Données non confirmées : à vérifier en jeu.']} />}
      <Warn items={plan.warnings.filter((w) => !w.startsWith('Données non confirmées'))} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="text-sm text-dim">Checklist</h3>
          <ul className="mt-2 space-y-1 text-sm text-fg">
            {plan.checklist.map((c) => (
              <li key={c}>
                <label className="flex min-h-9 items-start gap-2">
                  <input type="checkbox" className="mt-1" /> <span>{c}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="text-sm text-dim">Responsabilités</h3>
          <ul className="mt-2 space-y-1 text-sm text-fg">
            {plan.responsibilities.map((r) => (
              <li key={r.player}>
                <span className="text-dim">Joueur {r.player} :</span> {r.task}
              </li>
            ))}
          </ul>
          {plan.guides.length > 0 && (
            <p className="mt-3 text-sm text-dim">
              Guides :{' '}
              {plan.guides.map((g, i) => (
                <span key={g.slug}>
                  {i > 0 && ', '}
                  <Link className="underline" href={`/encyclopedie/${g.slug}`}>
                    {g.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
          <p className="mt-3 text-sm">
            <Link className="underline" href={`/encyclopedie/${heist.slug}`}>
              Fiche complète du braquage
            </Link>
          </p>
        </div>
      </div>
      {canPlanOperation ? (
        <div className="rounded-xl border border-line bg-panel p-4 text-sm">
          <p className="text-dim">
            Ouvre le formulaire d’une opération du clan prérempli. Rien n’est enregistré ni publié tant que vous n’avez pas validé.
          </p>
          <Link href={opHref} className="btn mt-3 inline-flex">
            Préparer une opération (brouillon)
          </Link>
        </div>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- équipement

function LoadoutPanel({ data, initial }: { data: StrategyData; initial?: StrategyInitial | undefined }) {
  const [budget, setBudget] = useState(initial?.budget && parseAmount(initial.budget) !== undefined ? initial.budget : '50000');
  const [style, setStyle] = useState<PlayStyle>(STYLES.find((x) => x === initial?.style) ?? 'polyvalent');
  const [shared, setShared] = useState('');
  const [note, setNote] = useState('');
  const amount = parseAmount(budget) ?? 0;
  const plan = useMemo(() => planLoadout(data, { budget: amount, style }), [data, amount, style]);
  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ budget, style }));
      setNote('Enregistré dans ce navigateur uniquement.');
    } catch {
      setNote('Enregistrement impossible dans ce navigateur.');
    }
  };
  const load = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const v = raw ? (JSON.parse(raw) as { budget?: unknown; style?: unknown }) : null;
      if (v && typeof v.budget === 'string' && STYLES.includes(v.style as PlayStyle)) {
        setBudget(v.budget);
        setStyle(v.style as PlayStyle);
        setNote('Équipement rechargé depuis ce navigateur.');
      } else setNote('Aucun équipement enregistré dans ce navigateur.');
    } catch {
      setNote('Lecture impossible dans ce navigateur.');
    }
  };
  const share = () => {
    const url = `${window.location.origin}/strategie?onglet=equipement&budget=${amount}&style=${style}`;
    setShared(url);
    void navigator.clipboard.writeText(url).then(
      () => setNote('Lien copié. Il ne contient que le budget et le style, aucune donnée personnelle.'),
      () => setNote('Copiez le lien affiché ci-dessous.'),
    );
  };
  return (
    <>
      <ToolHeader
        title="Planificateur d’équipement"
        text="Répartit votre budget entre arme principale, secondaire, protection, sac, soin et outil, avec une alternative moins chère quand elle existe."
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="l-budget" label="Budget ($)">
          <NumberInput id="l-budget" value={budget} onChange={setBudget} step={1000} />
        </Field>
        <Field id="l-style" label="Style de jeu">
          <select id="l-style" className="input" value={style} onChange={(e) => setStyle(e.target.value as PlayStyle)}>
            {STYLES.map((s) => (
              <option key={s} value={s}>
                {STYLE_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total" value={fmtMoney(plan.total)} />
        <Stat label="Reste" value={fmtMoney(plan.remaining)} />
        <Stat label="Budget" value={fmtMoney(plan.budget)} />
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[30rem] text-left text-sm">
          <caption className="sr-only">Équipement proposé</caption>
          <thead className="bg-panel-3 text-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-2">
                Poste
              </th>
              <th scope="col" className="px-3 py-2">
                Choix
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Coût
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.lines.map((l, i) => (
              <tr key={`${l.slot}-${i}`} className="border-t border-line align-top">
                <td className="px-3 py-2 text-dim">{l.slot}</td>
                <td className="px-3 py-2 text-fg">
                  {l.name}
                  <span className="block text-xs text-dim">{l.note}</span>
                  {l.cheaper && (
                    <span className="block text-xs text-dim">
                      Moins cher : {l.cheaper.name} ({fmtMoney(l.cheaper.cost)})
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-dim">{l.cost !== null ? fmtMoney(l.cost) : 'n.d.'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Warn items={[...plan.warnings, ...(plan.unpriced.length ? [`Prix non documenté : ${plan.unpriced.join(', ')}.`] : [])]} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={save}>
          Enregistrer dans ce navigateur
        </button>
        <button type="button" className="btn" onClick={load}>
          Recharger
        </button>
        <button type="button" className="btn" onClick={share}>
          Copier un lien de partage
        </button>
      </div>
      <p role="status" className="min-h-5 text-sm text-dim">
        {note}
      </p>
      {shared && <p className="break-all text-xs text-muted">{shared}</p>}
      <Notes items={plan.assumptions} />
    </>
  );
}

// ---------------------------------------------------------------- progression

function ProgressionPanel({ data }: { data: StrategyData }) {
  const [goals, setGoals] = useState<string[]>([]);
  const options = useMemo(
    () => [
      ...data.weapons.map((w) => ({ slug: w.slug, label: `Arme · ${w.name}` })),
      ...data.vehicles.map((v) => ({ slug: v.slug, label: `Véhicule · ${v.name}` })),
      ...data.heists.map((h) => ({ slug: h.slug, label: `Braquage · ${h.name}` })),
    ],
    [data],
  );
  const plan = useMemo(() => planProgression(data, goals), [data, goals]);
  const toggle = (slug: string) => setGoals((g) => (g.includes(slug) ? g.filter((s) => s !== slug) : [...g, slug].slice(-12)));
  return (
    <>
      <ToolHeader
        title="Planificateur de progression"
        text="Choisissez vos objectifs (jusqu’à 12) : l’ordre proposé va du moins cher au plus cher, avec le coût cumulé et les prérequis documentés."
      />
      <div className="max-h-64 overflow-y-auto rounded-xl border border-line bg-panel p-3">
        <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((o) => (
            <li key={o.slug}>
              <label className="flex min-h-9 items-center gap-2 text-sm text-dim">
                <input type="checkbox" checked={goals.includes(o.slug)} onChange={() => toggle(o.slug)} />
                <span className="truncate">{o.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      {plan.steps.length > 0 && (
        <>
          <Stat label="Coût total connu" value={fmtMoney(plan.total)} />
          <ol className="space-y-2">
            {plan.steps.map((s) => (
              <li key={s.slug} className="rounded-xl border border-line bg-panel px-4 py-3 text-sm">
                <span className="text-muted tabular-nums">{s.order}.</span> <span className="text-fg">{s.name}</span>
                <span className="ml-2 tabular-nums text-dim">{fmtMoney(s.subtotal)}</span>
                <span className="block text-xs text-dim">{s.note}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {plan.prerequisites.length > 0 && (
        <ul className="space-y-1 text-sm text-dim">
          {plan.prerequisites.map((p) => (
            <li key={p.goal}>
              {p.goal} exige : {p.requires.join(', ')}
            </li>
          ))}
        </ul>
      )}
      <Warn items={plan.unknown.length ? [`Coût non documenté : ${plan.unknown.join(', ')}.`] : []} />
      <Notes items={plan.assumptions} />
    </>
  );
}

// ---------------------------------------------------------------- début de Wipe

function WipePanel({ data }: { data: StrategyData }) {
  const [budget, setBudget] = useState('20000');
  const [players, setPlayers] = useState('1');
  const [experience, setExperience] = useState<Experience>('debutant');
  const [style, setStyle] = useState<PlayStyle>('polyvalent');
  const plan = useMemo(
    () => simulateWipeStart(data, { budget: parseAmount(budget) ?? 0, players: parseAmount(players) ?? 1, experience, style }),
    [data, budget, players, experience, style],
  );
  return (
    <>
      <ToolHeader
        title="Simulateur de début de Wipe"
        text="Simulation pédagogique : elle ne déclenche aucun Wipe, ne touche ni aux finances ni aux sessions du clan. Les départs collectifs se planifient avec /wipe."
      />
      <div className="grid gap-3 sm:grid-cols-4">
        <Field id="s-budget" label="Budget de départ ($)">
          <NumberInput id="s-budget" value={budget} onChange={setBudget} step={1000} />
        </Field>
        <Field id="s-players" label="Joueurs">
          <NumberInput id="s-players" value={players} onChange={setPlayers} max={8} />
        </Field>
        <Field id="s-exp" label="Expérience">
          <select id="s-exp" className="input" value={experience} onChange={(e) => setExperience(e.target.value as Experience)}>
            {EXPERIENCE.map((x) => (
              <option key={x} value={x}>
                {EXPERIENCE_LABELS[x]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="s-style" label="Style">
          <select id="s-style" className="input" value={style} onChange={(e) => setStyle(e.target.value as PlayStyle)}>
            {STYLES.map((s) => (
              <option key={s} value={s}>
                {STYLE_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <ol className="space-y-3">
        {plan.phases.map((p) => (
          <li key={p.title} className="rounded-xl border border-line bg-panel p-4">
            <h3 className="text-fg">{p.title}</h3>
            <p className="text-xs text-dim tabular-nums">Budget alloué : {fmtMoney(p.budget)}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-dim">
              {p.actions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            {p.heists.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {p.heists.map((h) => (
                  <li key={h.slug}>
                    <Link className="underline" href={`/encyclopedie/${h.slug}`}>
                      {h.name}
                    </Link>{' '}
                    <span className="text-dim">
                      · {h.difficulty}
                      {h.net !== null ? ` · net ${fmtMoney(h.net)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <Warn items={plan.warnings} />
      <Notes items={plan.assumptions} />
    </>
  );
}

// ---------------------------------------------------------------- lieux documentés

function PlacesPanel({ data }: { data: StrategyData }) {
  const [q, setQ] = useState('');
  const places = useMemo(() => placesDirectory(data.heists, q), [data.heists, q]);
  const located = places.filter((p) => p.x !== null && p.y !== null);
  const xs = located.map((p) => p.x!);
  const ys = located.map((p) => p.y!);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const sx = (v: number) => 20 + ((v - minX) / Math.max(1, maxX - minX)) * 360;
  const sy = (v: number) => 20 + ((v - minY) / Math.max(1, maxY - minY)) * 260;
  return (
    <>
      <ToolHeader
        title="Annuaire des lieux documentés"
        text="Lieux issus des fiches de braquage. Aucune carte du jeu n’est reproduite : le nuage de points place les lieux selon leurs coordonnées publiées (repère MetaForge), sans fond de carte ni conversion."
      />
      <div className="max-w-sm">
        <Field id="p-q" label="Rechercher un lieu ou un type">
          <input id="p-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} />
        </Field>
      </div>
      {located.length > 1 && (
        <figure className="rounded-xl border border-line bg-panel p-4">
          <figcaption className="mb-2 text-sm text-dim">Positions relatives (unités MetaForge, échelle non garantie)</figcaption>
          <svg viewBox="0 0 400 300" role="img" aria-label="Nuage de points des lieux documentés" className="h-auto w-full max-w-2xl">
            <rect x="0" y="0" width="400" height="300" rx="12" className="fill-panel-3" />
            {located.map((p) => (
              <g key={p.slug}>
                <circle cx={sx(p.x!)} cy={sy(p.y!)} r="5" className="fill-signal" />
                <title>{p.name}</title>
              </g>
            ))}
          </svg>
        </figure>
      )}
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">Lieux documentés</caption>
          <thead className="bg-panel-3 text-xs text-muted">
            <tr>
              {['Lieu', 'Type', 'Difficulté', 'Butin', 'Coordonnées', 'Indication'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {places.map((p) => (
              <tr key={p.slug} className="border-t border-line align-top">
                <th scope="row" className="px-3 py-2 font-normal text-fg">
                  <Link href={`/encyclopedie/${p.slug}`} className="hover:underline">
                    {p.name}
                  </Link>
                </th>
                <td className="px-3 py-2 text-dim">{p.typeFr ?? 'n.d.'}</td>
                <td className="px-3 py-2 text-dim">{p.difficulty}</td>
                <td className="px-3 py-2 tabular-nums text-dim">{p.potential !== null ? fmtMoney(p.potential) : 'n.d.'}</td>
                <td className="px-3 py-2 tabular-nums text-dim">{p.x !== null && p.y !== null ? `${p.x} ; ${p.y}` : 'non documentées'}</td>
                <td className="px-3 py-2 text-dim">{p.note ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
