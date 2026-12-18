'use client';

import { Glyph, GlyphNote } from '../ui/glyphs';
import { GameItemVisual } from '../assets/game-images';
import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  EXPERIENCE,
  STYLES,
  STYLE_LABELS,
  compareActivities,
  compareVehicles,
  fmtMoney,
  placesDirectory,
  planHeist,
  planLoadout,
  planProgression,
  simulateWipeStart,
  type ActivityInput,
  type Experience,
  type Loadout,
  type PlayStyle,
} from '@robrun/core/src/strategy/calculators';
import type { StrategyData } from '@robrun/core/src/strategy/types';
import { useFeedback } from '../feedback';
import { WeaponsWorkshop } from './weapons-workshop';
import { tabIndexForKey } from './tab-keys';
import { AttachToOperation } from '../command/attach-to-operation';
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

/** Ce que fait chaque outil de l'atelier, en une phrase : l'établi annonce son outil actif (phase 12.9.4). */
const TOOL_HINT: Record<string, string> = {
  armes: 'Comparer des armes côte à côte, selon des données publiées et sourcées.',
  vehicules: 'Classer les véhicules selon votre budget et votre usage.',
  rentabilite: 'Estimer ce que rapporte une activité à l’heure, avec vos hypothèses.',
  braquage: 'Préparer un braquage : équipe, matériel, étapes, puis planifier une opération.',
  equipement: 'Composer un équipement adapté à un budget et un style de jeu.',
  progression: 'Savoir quoi faire ensuite selon votre expérience.',
  wipe: 'Simuler un début de Wipe : un plan, rien n’est déclenché.',
  lieux: 'Retrouver les lieux documentés, sans coordonnée inventée.',
};
const TAB_KEY = 'robrun.strategy.tab.v1';

const EXPERIENCE_LABELS: Record<Experience, string> = { debutant: 'Débutant', intermediaire: 'Intermédiaire', expert: 'Expert' };
const STORAGE_KEY = 'robrun.strategy.equipement.v1';

export interface StrategyInitial {
  tab?: string | undefined;
  budget?: string | undefined;
  style?: string | undefined;
  weapons?: string[] | undefined;
}

export function StrategyHub({
  data,
  canPlanOperation,
  csrfToken,
  initial,
}: {
  data: StrategyData;
  canPlanOperation: boolean;
  csrfToken?: string | undefined;
  initial?: StrategyInitial;
}) {
  // Mémoire de l'établi : sans lien explicite, on rouvre le dernier outil utilisé sur ce navigateur (jamais envoyé au serveur).
  // Lecture via useSyncExternalStore : le rendu serveur reste « armes », le navigateur bascule ensuite sans erreur d'hydratation.
  const saved = useSyncExternalStore(
    (notify) => {
      window.addEventListener('storage', notify);
      return () => window.removeEventListener('storage', notify);
    },
    () => {
      try {
        return localStorage.getItem(TAB_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const [picked, setPicked] = useState<Tab | null>(null);
  const known = (v: string | null | undefined) => TABS.find(([id]) => id === v)?.[0];
  const tab: Tab = picked ?? known(initial?.tab) ?? known(saved) ?? 'armes';
  const choose = (next: Tab) => {
    setPicked(next);
    try {
      localStorage.setItem(TAB_KEY, next);
      const url = new URL(window.location.href);
      url.searchParams.set('onglet', next); // lien partageable vers l'outil ouvert
      window.history.replaceState(null, '', url);
    } catch {
      /* stockage ou historique indisponible */
    }
  };
  const onTabKey = (ev: React.KeyboardEvent, i: number) => {
    const target = tabIndexForKey(ev, i, TABS.length);
    if (target === null) return;
    ev.preventDefault();
    choose(TABS[target]![0]);
    document.getElementById(`tab-${TABS[target]![0]}`)?.focus();
  };
  return (
    <div className="space-y-5">
      <label className="block sm:hidden">
        <span className="da-label">Outil</span>
        <select
          value={tab}
          onChange={(ev) => choose(ev.target.value as Tab)}
          aria-label="Choisir l’outil de stratégie"
          className="mt-1 min-h-12 w-full rounded-xl border border-white/10 bg-[#18151a] px-4 text-base text-fg"
        >
          {TABS.map(([id, label], i) => (
            <option key={id} value={id}>
              {i + 1}. {label}
            </option>
          ))}
        </select>
      </label>
      <div role="tablist" aria-label="Outils de stratégie" className="hidden grid-cols-4 gap-2 sm:grid xl:grid-cols-8">
        {TABS.map(([id, label], i) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => choose(id)}
            onKeyDown={(ev) => onTabKey(ev, i)}
            className="da-slot"
          >
            <span className="da-slot-n" aria-hidden="true">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="text-sm font-medium">{label}</span>
          </button>
        ))}
      </div>
      <p className="da-bench" aria-live="polite">
        <span className="da-label">SUR L’ÉTABLI</span>
        <span>
          <strong className="font-medium text-fg">{TABS.find(([id]) => id === tab)?.[1]}</strong> — {TOOL_HINT[tab]}
        </span>
      </p>
      <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-5">
        {tab === 'armes' && <WeaponsWorkshop data={data} canPlanOperation={canPlanOperation} initialPick={initial?.weapons} />}
        {tab === 'vehicules' && <VehiclesPanel data={data} />}
        {tab === 'rentabilite' && <ProfitPanel />}
        {tab === 'braquage' && <HeistPanel data={data} canPlanOperation={canPlanOperation} />}
        {tab === 'equipement' && <LoadoutPanel data={data} initial={initial} csrfToken={csrfToken} />}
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
      <div className="flex flex-wrap items-center gap-4 text-dim">
        <Glyph kind="car" className="h-12 w-28 u-text" />
        <Glyph kind="helicopter" className="h-12 w-28 u-text" />
        <GlyphNote />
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
          <fieldset key={i} className="card p-4">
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
        <div className="card p-4">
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
        <div className="card p-4">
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
        <div className="card p-4 text-sm">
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

const SLOT_LABEL: Record<string, string> = {
  principale: 'Arme principale',
  secondaire: 'Arme secondaire',
  protection: 'Protection',
  sac: 'Sac',
  soin: 'Soin',
  outil: 'Outil',
  munitions: 'Munitions',
  cles: 'Clés',
};

/** Équipement présenté comme un inventaire : un emplacement par poste, visuel (image validée ou silhouette), coût et part du budget. */
function LoadoutBag({ lines, budget, total }: { lines: Loadout['lines']; budget: number; total: number }) {
  const pct = (c: number | null) => (c !== null && budget > 0 ? Math.min(100, Math.round((c / budget) * 100)) : 0);
  return (
    <section aria-label="Équipement proposé" className="space-y-3">
      {budget > 0 && (
        <div
          role="img"
          aria-label={`Budget utilisé : ${Math.min(100, Math.round((total / budget) * 100))} %`}
          className="flex h-2.5 overflow-hidden rounded-full bg-panel-3"
        >
          {lines.map((l, i) =>
            l.cost ? (
              <span key={`${l.slot}-${i}`} style={{ width: `${pct(l.cost)}%`, opacity: 1 - (i % 4) * 0.18 }} className="bg-[var(--u)]" />
            ) : null,
          )}
        </div>
      )}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {lines.map((l, i) => (
          <li key={`${l.slot}-${i}`} className="da-raised flex gap-3 rounded-xl p-3">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-[#15121a] text-dim">
              <GameItemVisual
                slug={l.slug}
                kind={l.slot === 'principale' ? 'rifle' : l.slot === 'secondaire' ? 'pistol' : 'generic'}
                className="size-12 object-contain"
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-muted">{SLOT_LABEL[l.slot] ?? l.slot}</span>
              <span className="block text-sm font-medium text-fg">{l.name}</span>
              <span className="block text-xs text-dim">{l.note}</span>
              {l.cheaper && (
                <span className="block text-xs text-dim">
                  Moins cher : {l.cheaper.name} ({fmtMoney(l.cheaper.cost)})
                </span>
              )}
              <span className="mt-1 block text-sm tabular-nums">
                {l.cost !== null ? fmtMoney(l.cost) : <span className="text-muted">n.d.</span>}
                {l.cost ? <span className="ml-2 text-xs text-muted">{pct(l.cost)} % du budget</span> : null}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LoadoutPanel({
  data,
  initial,
  csrfToken,
}: {
  data: StrategyData;
  initial?: StrategyInitial | undefined;
  csrfToken?: string | undefined;
}) {
  const fb = useFeedback();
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
      () => {
        setNote('Lien copié. Il ne contient que le budget et le style, aucune donnée personnelle.');
        fb.success('Lien copié.');
      },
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
      <LoadoutBag lines={plan.lines} budget={plan.budget} total={plan.total} />
      {csrfToken && (
        <AttachToOperation csrfToken={csrfToken} items={plan.lines.flatMap((l) => (l.slug ? [{ slug: l.slug, label: l.name }] : []))} />
      )}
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
      <div className="max-h-64 overflow-y-auto card p-3">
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
              <li key={s.slug} className="card px-4 py-3 text-sm">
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
          <li key={p.title} className="card p-4">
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
        <figure className="card p-4">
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
