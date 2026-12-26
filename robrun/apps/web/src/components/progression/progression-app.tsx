'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useScrollHints } from '@/components/ui/scroll-rail';
import Link from 'next/link';
import { TITLES } from '@robrun/core/src/progression/catalog';
import { LEVEL_BANDS, MAX_LEVEL, xpForLevel } from '@robrun/core/src/progression/curve';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { RARITY_STYLE, TrophyArt, type RarityId } from './trophy-art';
import { GameIcon } from '@/components/ui/game-icon';
import type { CardMap } from '@robrun/core/src/identity/view';
import { CardAvatar, LevelTag, cardOf } from '@/components/identity/card-bits';
import {
  CHALLENGE_ICON,
  CLAN_ICON,
  GOAL_REACHED_ICON,
  PROFILE_FRAME_ICON,
  DISTINCTION_BY_CATEGORY,
  DISTINCTION_CHALLENGE_ICON,
  distinctionIcon,
  SEASON_CRATE_ICON,
  SEASON_SCENE,
  SEASON_EXTRA_ICON,
  SEASON_ICON,
  SEASON_SEAL_ICON,
  seasonTheme,
  TITLE_ICON,
  CELEBRATION_ICON,
  levelGradeIcon,
  levelIcon,
  levelCrestId,
  levelMilestoneId,
} from '@/lib/premium-art';

/* ------------------------------------------------------------------------------------------------ types (miroir des DTO du cœur) */
interface LevelProgress {
  level: number;
  into: number;
  needed: number;
  ratio: number;
}
interface TrophyTier {
  tier: number;
  at: number;
  rarity: RarityId;
  unlocked: boolean;
  unlockedAt: string | null;
  description: string;
  /** Faux tant que le contenu nécessaire n'existe pas encore (palier « à venir »). */
  available: boolean;
}
export interface TrophyDto {
  key: string;
  category: string;
  name: string;
  emblem: string;
  secret: boolean;
  locked: boolean;
  description: string;
  tiers: TrophyTier[];
  currentTier: number;
  value: number | null;
  nextAt: number | null;
  percent: number | null;
  bestRarity: RarityId | null;
  action: { href: string; label: string } | null;
}
interface Near {
  kind: 'trophy' | 'level' | 'title';
  key: string;
  label: string;
  hint: string;
  value: number;
  target: number;
  percent: number;
  rarity: RarityId | null;
  href: string | null;
  actionLabel: string | null;
}
interface Discover {
  key: string;
  label: string;
  hint: string;
  rarity: RarityId;
  href: string | null;
  actionLabel: string | null;
}
interface Challenge {
  id: string;
  title: string;
  description: string;
  period: string;
  periodLabel: string;
  target: number;
  value: number;
  rewardXp: number;
  done: boolean;
  deadline: string | null;
  state: 'ACTIVE' | 'DONE' | 'UPCOMING' | 'EXPIRED';
}
interface Goal {
  id: string;
  title: string;
  description: string;
  financial: boolean;
  target: number;
  value: number;
  stages: { at: number; label: string; reached: boolean }[];
  rewardXp: number;
  endsAt: string | null;
  completedAt: string | null;
  state: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  helpers?: string[];
}
export interface Overview {
  enabled: boolean;
  level: LevelProgress;
  band: { index: number; name: string };
  xpTotal: number;
  xpThisWeek: number;
  visibility: 'PRIVATE' | 'CLAN';
  equippedTitle: { key: string; label: string } | null;
  showcase: TrophyDto[];
  recent: { key: string; name: string; tier: number; rarity: RarityId; at: string }[];
  trophyCount: { unlocked: number; total: number };
  near: Near[];
  discover: Discover[];
  challenges: Challenge[];
  goals: Goal[];
  stats: { label: string; value: string }[];
  celebrate: { fromLevel: number; toLevel: number } | null;
  rankingsEnabled: boolean;
  seasonsEnabled: boolean;
}
interface TitleDto {
  key: string;
  label: string;
  hint: string;
  unlocked: boolean;
  equipped: boolean;
  secret: boolean;
  rarity: RarityId;
}
interface BoardRow {
  rank: number;
  userId: string;
  name: string;
  avatar: string | null;
  level: number;
  value: number;
  title: string | null;
  me: boolean;
}
interface BoardResult {
  board: string;
  enabled: boolean;
  unit: string;
  rows: BoardRow[];
  cards?: CardMap;
  me: { rank: number; value: number } | null;
  optedIn: boolean;
  note: string;
}
interface Season {
  id: string;
  number: number;
  name: string;
  status: string;
  startsAt: string;
  endsAt: string | null;
  mine: { rank: number; xp: number; level: number } | null;
  podium: { rank: number; userId: string; name: string; xp: number }[];
}

const TABS = [
  ['apercu', 'Vue d’ensemble'],
  ['accomplissements', 'Accomplissements'],
  ['defis', 'Défis'],
  ['titres', 'Titres'],
  ['objectifs', 'Objectifs du clan'],
  ['classements', 'Classements'],
  ['historique', 'Historique'],
  ['saisons', 'Saisons'],
] as const;
type Tab = (typeof TABS)[number][0];

const BOARDS = [
  ['xp', 'Expérience'],
  ['week', 'Cette semaine'],
  ['operations', 'Opérations'],
  ['academy', 'Académie'],
  ['trophies', 'Trophées'],
  ['season', 'Saison'],
] as const;

const ANIM_KEY = 'robrun.prog.anim';
const SEEN_KEY = 'robrun.prog.seen.v1';
const ANIM_EVENT = 'robrun-prog-anim';
function subscribeAnim(cb: () => void) {
  window.addEventListener(ANIM_EVENT, cb);
  return () => window.removeEventListener(ANIM_EVENT, cb);
}
/** Préférence d'animation : choix enregistré, sinon l'inverse de « réduire les animations » du système. */
function readAnim(): boolean {
  try {
    const stored = localStorage.getItem(ANIM_KEY);
    if (stored) return stored === 'on';
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------------------------------ éléments communs */
function Bar({ percent, label, thin = false }: { percent: number; label: string; thin?: boolean }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      className={`xp-bar ${thin ? 'xp-bar-thin' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={p}
    >
      <span style={{ width: `${p}%` }} />
    </div>
  );
}

function RarityChip({ rarity }: { rarity: RarityId }) {
  return (
    <span className="rarity-chip" style={{ ['--c' as string]: RARITY_STYLE[rarity].glow }}>
      {RARITY_STYLE[rarity].label}
    </span>
  );
}

function deadlineLabel(iso: string | null, now: number): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'terminé';
  const h = Math.floor(ms / 3_600_000);
  if (h < 48) return `encore ${Math.max(1, h)} h`;
  return `encore ${Math.floor(h / 24)} j`;
}

/* ------------------------------------------------------------------------------------------------ vue d'ensemble */
function LevelHero({ o, celebrate, csrf, onChange }: { o: Overview; celebrate: boolean; csrf: string; onChange: () => void }) {
  const fb = useFeedback();
  const lp = o.level;
  const isMax = lp.needed === 0;
  const toggle = async () => {
    const next = o.visibility === 'CLAN' ? 'PRIVATE' : 'CLAN';
    const r = await api('/api/progression/visibility', csrf, { method: 'PUT', json: { visibility: next } });
    if (r.ok) {
      fb.success(
        next === 'CLAN' ? 'Votre progression est visible des membres (classements, fiche).' : 'Votre progression est de nouveau privée.',
      );
      onChange();
    } else fb.error(r.message);
  };
  return (
    <section className={`prog-card ${celebrate ? 'level-celebrate' : ''}`} data-band={o.band.index} aria-labelledby="prog-level">
      <div className="prog-card-body">
        <div className="level-orb level-orb-lg" style={{ ['--p' as string]: Math.round(lp.ratio * 100) }}>
          <GameIcon
            id={levelCrestId(o.level.level)}
            size={56}
            className="level-emblem"
            label={`Écusson du niveau ${o.level.level}, grade ${o.band.name}`}
          />
          <div className="text-center leading-none">
            <span className="block text-xs text-dim">Niveau</span>
            <span className="stat-num block text-5xl" id="prog-level">
              {lp.level}
            </span>
            {levelGradeIcon(lp.level) && <GameIcon id={levelGradeIcon(lp.level)!} size={28} className="mx-auto mt-1" />}
            {levelMilestoneId(lp.level) && (
              <GameIcon
                id={levelMilestoneId(lp.level)!}
                size={28}
                className="mx-auto mt-1"
                label={`Jalon du niveau ${levelMilestoneId(lp.level)!.slice(6)}`}
              />
            )}
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-3" style={{ minWidth: '14rem' }}>
          <div>
            <p className="display text-2xl leading-tight sm:text-3xl">{o.band.name}</p>
            <p className="text-sm text-dim">
              {o.equippedTitle ? (
                <>
                  Titre : <span className="font-medium text-fg">{o.equippedTitle.label}</span>
                </>
              ) : (
                'Aucun titre équipé'
              )}
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="stat-num text-xl">
                {o.xpTotal.toLocaleString('fr-FR')} <span className="text-sm font-normal text-dim">points d’expérience</span>
              </p>
              <p className="text-sm text-dim">
                {isMax ? 'Niveau maximal' : `Niveau ${lp.level + 1} dans ${(lp.needed - lp.into).toLocaleString('fr-FR')} points`}
              </p>
            </div>
            <Bar percent={lp.ratio * 100} label="Progression vers le niveau suivant" />
          </div>
          <dl className="prog-card-stats">
            <div data-volatile>
              <dt>Cette semaine</dt>
              <dd className="stat-num">+{o.xpThisWeek.toLocaleString('fr-FR')}</dd>
            </div>
            <div>
              <dt>Trophées</dt>
              <dd className="stat-num">
                {o.trophyCount.unlocked}
                <span className="text-sm font-normal text-dim"> / {o.trophyCount.total}</span>
              </dd>
            </div>
            <div>
              <dt>Défis accomplis</dt>
              <dd className="stat-num">{o.stats.find((x) => x.label.startsWith('Défis'))?.value ?? '0'}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="prog-card-foot">
        <button type="button" role="switch" aria-checked={o.visibility === 'CLAN'} className="btn !py-1.5" onClick={() => void toggle()}>
          {o.visibility === 'CLAN' ? 'Visible des membres' : 'Privée'}
        </button>
        <span className="text-sm text-dim">
          {o.visibility === 'CLAN'
            ? 'Votre niveau et vos trophées apparaissent dans les classements et sur votre fiche. Jamais de donnée financière.'
            : 'Vous seul voyez votre progression. Passez en visible pour figurer dans les classements.'}
        </span>
      </div>
    </section>
  );
}

/** Parcours : les paliers d'emblème de 1 à 100, ce qui est acquis, où l'on en est, et les titres qui attendent en chemin. */
function LevelPath({ level, ratio }: { level: number; ratio: number }) {
  const levelTitles = TITLES.flatMap((t) => (t.condition.kind === 'level' ? [{ level: t.condition.level, label: t.label }] : []));
  const nodes = LEVEL_BANDS.map((b, i) => {
    const next = LEVEL_BANDS[i + 1]?.from ?? MAX_LEVEL + 1;
    const state = level >= next ? 'done' : level >= b.from ? 'current' : 'todo';
    const span = next - b.from;
    const within = state === 'current' ? Math.min(1, (level - b.from + ratio) / span) : state === 'done' ? 1 : 0;
    return { ...b, idx: i, next, state, within, titles: levelTitles.filter((t) => t.level >= b.from && t.level < next) };
  });
  return (
    <section aria-labelledby="path" className="space-y-3">
      <h2 id="path" className="sec-title">
        Votre parcours
      </h2>
      <ol className="prog-path" tabIndex={0} aria-label="Paliers de niveau, de Recrue à Mythe">
        {nodes.map((n) => (
          <li key={n.name} className="prog-node" data-state={n.state}>
            <span className="prog-node-dot" aria-hidden="true" />
            <GameIcon id={levelIcon(n.idx)} size={40} className="prog-node-emblem" />
            <p className="font-medium">{n.name}</p>
            <p className="text-xs tabular-nums text-dim">
              Niveau {n.from}
              {n.next - 1 > n.from ? ` à ${Math.min(n.next - 1, MAX_LEVEL)}` : ''}
            </p>
            <p className="text-xs tabular-nums text-muted">{xpForLevel(n.from).toLocaleString('fr-FR')} pts</p>
            {n.state === 'current' && <Bar percent={n.within * 100} label={`Palier ${n.name} : ${Math.round(n.within * 100)} %`} thin />}
            {n.titles.map((t) => (
              <span key={t.label} className="prog-node-title" data-on={level >= t.level}>
                {t.label}
              </span>
            ))}
            <span className="sr-only">
              {n.state === 'done' ? 'Palier franchi' : n.state === 'current' ? 'Palier en cours' : 'Palier à venir'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function NearList({ items }: { items: Near[] }) {
  if (!items.length) return <Empty>Vous avez tout débloqué pour l’instant. De nouveaux paliers apparaîtront.</Empty>;
  return (
    <ul className="space-y-3">
      {items.map((n) => (
        <li key={n.key} className="card space-y-1.5 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">{n.label}</span>
            <span className="text-sm tabular-nums text-dim">
              {n.value.toLocaleString('fr-FR')} / {n.target.toLocaleString('fr-FR')}
            </span>
          </div>
          <Bar percent={n.percent} label={`${n.label} : ${n.percent} %`} thin />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-dim">{n.hint}</p>
            {n.href && (
              <Link href={n.href} className="btn-quiet text-sm">
                {n.actionLabel ?? 'Y aller'}
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function DiscoverList({ items }: { items: Discover[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-2">
      {items.map((d) => (
        <li key={d.key} className="discover-row" style={{ ['--c' as string]: RARITY_STYLE[d.rarity].glow }}>
          <span className="discover-dot" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{d.label}</p>
            <p className="text-sm text-dim">{d.hint}</p>
          </div>
          {d.href && (
            <Link href={d.href} className="btn !py-1.5 text-sm">
              {d.actionLabel ?? 'Commencer'}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Icône d'un défi selon sa période (cosmétique) : quotidien, hebdomadaire, sinon saison/événement. */
const challengeIcon = (periodLabel: string): string =>
  periodLabel === 'Quotidien' ? CHALLENGE_ICON.DAILY : periodLabel === 'Hebdomadaire' ? CHALLENGE_ICON.WEEKLY : CHALLENGE_ICON.SEASON;

function ChallengeCard({ c }: { c: Challenge }) {
  const [now] = useState(() => Date.now());
  const left = deadlineLabel(c.deadline, now);
  return (
    <li className="card space-y-2 p-3" data-state={c.state}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GameIcon id={challengeIcon(c.periodLabel)} size={32} className="challenge-icon" />
          <span className="chip chip-u">{c.periodLabel}</span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <GameIcon id={DISTINCTION_CHALLENGE_ICON} size={20} />
            {c.title}
          </span>
        </div>
        <span className="text-sm text-dim" data-volatile>
          {c.state === 'DONE' ? 'Accompli' : c.state === 'UPCOMING' ? 'Bientôt' : left}
          {c.rewardXp > 0 && ` · +${c.rewardXp} points`}
        </span>
      </div>
      {c.description && <p className="text-sm text-dim">{c.description}</p>}
      <Bar percent={(c.value / c.target) * 100} label={`${c.title} : ${c.value} sur ${c.target}`} thin />
      <p className="text-xs tabular-nums text-dim">
        {c.value} / {c.target}
      </p>
    </li>
  );
}

function GoalCard({ g, cards }: { g: Goal; cards?: CardMap }) {
  const pct = (g.value / g.target) * 100;
  return (
    <li className="card space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <GameIcon id={g.completedAt ? GOAL_REACHED_ICON : g.financial ? CLAN_ICON.loot : CLAN_ICON.goal} size={40} className="shrink-0" />
          <div>
            <h3 className="font-medium">{g.title}</h3>
            {g.description && <p className="text-sm text-dim">{g.description}</p>}
          </div>
        </div>
        <span className="chip">{g.state === 'COMPLETED' ? 'Atteint' : g.state === 'EXPIRED' ? 'Expiré' : 'En cours'}</span>
      </div>
      <div className="relative pt-1">
        <Bar percent={pct} label={`${g.title} : ${g.value} sur ${g.target}`} />
        {g.stages.map((s) => (
          <span
            key={s.at}
            className={`absolute top-0 -translate-x-1/2 text-[0.625rem] ${s.reached ? 'text-fg' : 'text-muted'}`}
            style={{ left: `${(s.at / g.target) * 100}%` }}
            title={s.label}
          >
            ◆
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-dim">
        <span className="tabular-nums">
          {Math.min(g.value, g.target)} / {g.target}
        </span>
        <span>
          {g.stages.find((s) => !s.reached)
            ? `Prochaine étape : ${g.stages.find((s) => !s.reached)!.label}`
            : g.state === 'COMPLETED'
              ? 'Objectif atteint ensemble'
              : 'Dernière ligne droite'}
          {g.rewardXp > 0 && ` · +${g.rewardXp} points pour chaque participant`}
        </span>
      </div>
      {g.helpers && g.helpers.length > 0 && (
        <ul className="flex flex-wrap items-center gap-1" aria-label="Membres récompensés">
          {g.helpers.map((id) => (
            <li key={id}>
              <CardAvatar card={cardOf(cards, id)} name="Membre" size={28} />
            </li>
          ))}
        </ul>
      )}
      {g.financial && <p className="text-xs text-muted">Objectif en nombre de contributions : il ne modifie jamais la banque.</p>}
    </li>
  );
}

function Overview_({ o, csrf, goto, onChange }: { o: Overview; csrf: string; goto: (t: Tab) => void; onChange: () => void }) {
  const current = o.challenges.find((c) => c.state === 'ACTIVE');
  const goal = o.goals.find((g) => g.state === 'ACTIVE');
  return (
    <div className="space-y-6">
      <LevelHero o={o} celebrate={false} csrf={csrf} onChange={onChange} />
      <LevelPath level={o.level.level} ratio={o.level.ratio} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="near" className="space-y-3">
          <h2 id="near" className="sec-title">
            Prochaines récompenses
          </h2>
          <NearList items={o.near} />
          {o.discover.length > 0 && (
            <>
              <h3 className="text-sm font-medium text-dim">{o.level.level < 10 ? 'Pour démarrer' : 'À découvrir'}</h3>
              <DiscoverList items={o.discover} />
            </>
          )}
        </section>
        <div className="space-y-6">
          <section aria-labelledby="vitrine" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="vitrine" className="sec-title flex items-center gap-2">
                <GameIcon id={o.showcase.length >= 6 ? PROFILE_FRAME_ICON.legendary : PROFILE_FRAME_ICON.standard} size={32} />
                Votre vitrine
              </h2>
              <button type="button" className="btn-quiet text-sm" onClick={() => goto('accomplissements')}>
                Choisir les trophées
              </button>
            </div>
            {o.showcase.length ? (
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6">
                {o.showcase.map((t) => (
                  <li key={t.key} className="flex flex-col items-center gap-1 text-center">
                    <TrophyArt emblem={t.emblem} rarity={t.bestRarity} size={64} artKey={t.key} tier={t.currentTier} />
                    <span className="text-xs text-dim">{t.name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Vitrine vide : épinglez jusqu’à six trophées dans l’onglet Accomplissements.</Empty>
            )}
            <p className="text-sm text-dim">
              {o.trophyCount.unlocked} trophée{o.trophyCount.unlocked > 1 ? 's' : ''} sur {o.trophyCount.total}.
            </p>
          </section>
          <section aria-labelledby="def" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="def" className="sec-title">
                Défi en cours
              </h2>
              <button type="button" className="btn-quiet text-sm" onClick={() => goto('defis')}>
                Tous les défis
              </button>
            </div>
            {current ? (
              <ul>
                <ChallengeCard c={current} />
              </ul>
            ) : (
              <Empty>Aucun défi actif pour le moment. Rien à rattraper : revenez quand vous voulez.</Empty>
            )}
          </section>
          <section aria-labelledby="obj" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="obj" className="sec-title">
                Objectif collectif
              </h2>
              <button type="button" className="btn-quiet text-sm" onClick={() => goto('objectifs')}>
                Voir tout
              </button>
            </div>
            {goal ? (
              <ul>
                <GoalCard g={goal} />
              </ul>
            ) : (
              <Empty>Aucun objectif collectif en cours.</Empty>
            )}
          </section>
        </div>
      </div>
      <section aria-labelledby="rec" className="space-y-3">
        <h2 id="rec" className="sec-title">
          Derniers trophées
        </h2>
        {o.recent.length ? (
          <ul className="flex flex-wrap gap-3">
            {o.recent.map((t) => (
              <li key={`${t.key}${t.tier}`} className="card flex items-center gap-3 p-3">
                <TrophyArt emblem={o.showcase.find((s) => s.key === t.key)?.emblem ?? 'star'} rarity={t.rarity} size={44} />
                <div>
                  <p className="text-sm font-medium">{t.name}</p>
                  <p className="text-xs text-dim">
                    {RARITY_STYLE[t.rarity].label} · {formatDate(t.at)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Votre premier trophée n’est pas loin : terminez un module d’Académie ou participez à une opération.</Empty>
        )}
      </section>
      <section aria-labelledby="stats" className="space-y-3">
        <h2 id="stats" className="sec-title">
          Vos chiffres
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-volatile>
          {o.stats.map((s) => (
            <div key={s.label} className="card p-3">
              <dt className="text-xs text-dim">{s.label}</dt>
              <dd className="stat-num mt-1 text-2xl">{s.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">Calculés uniquement à partir des activités enregistrées sur la plateforme.</p>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ accomplissements */
function Trophies({
  csrf,
  showcaseKeys,
  onShowcase,
  animate,
}: {
  csrf: string;
  showcaseKeys: string[];
  onShowcase: () => void;
  animate: boolean;
}) {
  const fb = useFeedback();
  const [data, setData] = useState<{ categories: { name: string; items: TrophyDto[] }[]; unlocked: number; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cat, setCat] = useState('Tous');
  const [show, setShow] = useState<'all' | 'yes' | 'no'>('all');
  const [rar, setRar] = useState<'ALL' | RarityId>('ALL');
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [pins, setPins] = useState<string[]>(showcaseKeys);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void api<{ categories: { name: string; items: TrophyDto[] }[]; unlocked: number; total: number }>(
      '/api/progression/trophies',
      csrf,
    ).then((r) => {
      if (!live) return;
      if (!r.ok) return setErr(r.message);
      setErr(null);
      setData(r.data);
      // Nouveautés depuis la dernière visite : mises en avant UNE fois (jamais de notification répétée).
      try {
        const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
        const nowKeys = r.data.categories.flatMap((c) =>
          c.items.flatMap((t) => t.tiers.filter((x) => x.unlocked).map((x) => `${t.key}:${x.tier}`)),
        );
        if (seen.size > 0) setFresh(new Set(nowKeys.filter((k) => !seen.has(k)).map((k) => k.split(':')[0]!)));
        localStorage.setItem(SEEN_KEY, JSON.stringify(nowKeys));
      } catch {
        /* stockage indisponible : aucune mise en avant */
      }
    });
    return () => {
      live = false;
    };
  }, [csrf, tick]);
  const load = () => setTick((t) => t + 1);

  const togglePin = async (key: string) => {
    const next = pins.includes(key) ? pins.filter((k) => k !== key) : [...pins, key];
    if (next.length > 6) return fb.error('La vitrine contient six trophées au plus.');
    const r = await api('/api/progression/showcase', csrf, { method: 'PUT', json: { keys: next } });
    if (r.ok) {
      setPins(next);
      onShowcase();
    } else fb.error(r.message);
  };

  const cats = useMemo(() => ['Tous', ...(data?.categories.map((c) => c.name) ?? [])], [data]);
  if (err) return <ErrorBox message={err} onRetry={load} />;
  if (!data) return <Loading />;
  const items = data.categories
    .filter((c) => cat === 'Tous' || c.name === cat)
    .flatMap((c) => c.items)
    .filter((t) => (show === 'all' ? true : show === 'yes' ? !t.locked : t.locked))
    .filter((t) => rar === 'ALL' || (t.bestRarity ?? t.tiers[0]?.rarity ?? 'COMMON') === rar || t.tiers.some((x) => x.rarity === rar));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-dim">
          <span className="stat-num text-xl text-fg">{data.unlocked}</span> / {data.total} débloqués
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par état">
          {(
            [
              ['all', 'Tous'],
              ['yes', 'Débloqués'],
              ['no', 'À débloquer'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" className="btn !py-1.5" aria-pressed={show === k} onClick={() => setShow(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Rareté">
        {(['ALL', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'] as const).map((r) => (
          <button
            key={r}
            type="button"
            className="rarity-filter"
            aria-pressed={rar === r}
            style={r === 'ALL' ? undefined : { ['--c' as string]: RARITY_STYLE[r].glow }}
            onClick={() => setRar(r)}
          >
            {r === 'ALL' ? 'Toutes les raretés' : RARITY_STYLE[r].label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Catégories">
        {cats.map((c) => (
          <button
            key={c}
            type="button"
            className="chip"
            aria-pressed={cat === c}
            data-on={cat === c}
            onClick={() => setCat(c)}
            style={cat === c ? { background: 'var(--u-soft)', color: 'var(--u)' } : undefined}
          >
            {c !== 'Tous' && DISTINCTION_BY_CATEGORY[c] && (
              <GameIcon id={DISTINCTION_BY_CATEGORY[c]} size={20} className="mr-1.5 inline-block align-middle" />
            )}
            {c}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <Empty>Aucun accomplissement dans cette sélection.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((t) => {
            const rarity = t.bestRarity ?? t.tiers[0]?.rarity ?? 'COMMON';
            const pinned = pins.includes(t.key);
            return (
              <li
                key={t.key}
                className="trophy-card"
                data-locked={t.locked}
                data-rarity={rarity}
                data-fresh={animate && fresh.has(t.key) ? 'true' : undefined}
                style={{ ['--c' as string]: RARITY_STYLE[rarity].glow }}
              >
                <TrophyArt
                  emblem={t.emblem}
                  rarity={t.locked && t.secret ? null : rarity}
                  locked={t.locked}
                  size={72}
                  artKey={t.key}
                  tier={t.currentTier}
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 font-medium leading-snug">
                      {t.secret && <GameIcon id={distinctionIcon(t.category, true)} size={18} />}
                      {t.name}
                    </h3>
                    {!t.locked && <RarityChip rarity={rarity} />}
                  </div>
                  <p className="text-sm text-dim">{t.description}</p>
                  {t.tiers.length > 0 && (
                    <div className="flex items-center gap-1.5" aria-label={`Palier ${t.currentTier} sur ${t.tiers.length}`}>
                      {t.tiers.map((x) => (
                        <span
                          key={x.tier}
                          className="tier-pip"
                          data-on={x.unlocked}
                          style={{ ['--c' as string]: RARITY_STYLE[x.rarity].glow }}
                          data-future={!x.available}
                          title={`${x.description} (${RARITY_STYLE[x.rarity].label})${x.available ? '' : ' : nécessite du contenu à venir'}`}
                        />
                      ))}
                      <span className="ml-1 text-xs text-dim">
                        {t.currentTier}/{t.tiers.length}
                      </span>
                    </div>
                  )}
                  {t.nextAt !== null && t.value !== null && t.percent !== null && (
                    <>
                      <Bar percent={t.percent} label={`${t.name} : ${t.value} sur ${t.nextAt}`} thin />
                      <p className="text-xs tabular-nums text-dim">
                        {Math.min(t.value, t.nextAt)} / {t.nextAt}
                      </p>
                    </>
                  )}
                  {t.nextAt !== null && t.tiers.find((x) => x.tier === t.currentTier + 1 && !x.available) && (
                    <p className="text-xs text-muted">Palier suivant : nécessite du contenu à venir.</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {t.action && t.nextAt !== null && t.tiers.find((x) => x.tier === t.currentTier + 1)?.available && (
                      <Link href={t.action.href} className="btn-quiet text-sm">
                        {t.action.label}
                      </Link>
                    )}
                    {!t.locked && (
                      <button type="button" className="btn-quiet text-sm" aria-pressed={pinned} onClick={() => void togglePin(t.key)}>
                        {pinned ? 'Retirer de la vitrine' : 'Mettre en vitrine'}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ défis, titres, objectifs */
function Challenges({ o }: { o: Overview }) {
  const groups = ['Quotidien', 'Hebdomadaire', 'Mensuel', 'Permanent', 'Événement'];
  if (!o.challenges.length) return <Empty>Aucun défi actif. Les administrateurs peuvent en créer ; vous n’avez rien à rattraper.</Empty>;
  return (
    <div className="space-y-6">
      <p className="text-sm text-dim">
        Aucune obligation quotidienne : les défis sont des occasions, pas des devoirs. Ce que vous avez déjà fait compte, et un défi non
        terminé ne vous retire jamais de progression.
      </p>
      {groups.map((g) => {
        const list = o.challenges.filter((c) => c.periodLabel === g);
        if (!list.length) return null;
        return (
          <section key={g} aria-label={g} className="space-y-2">
            <h2 className="sec-title">{g}</h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {list.map((c) => (
                <ChallengeCard key={c.id} c={c} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Titles({ csrf, onChange }: { csrf: string; onChange: () => void }) {
  const fb = useFeedback();
  const [titles, setTitles] = useState<TitleDto[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void api<{ titles: TitleDto[] }>('/api/progression/titles', csrf).then((r) => {
      if (!live) return;
      if (r.ok) setTitles(r.data.titles);
      else setErr(r.message);
    });
    return () => {
      live = false;
    };
  }, [csrf, tick]);
  const load = () => setTick((t) => t + 1);
  const equip = async (key: string | null) => {
    const r = await api('/api/progression/titles', csrf, { method: 'PUT', json: { key } });
    if (r.ok) {
      fb.success(key ? 'Titre équipé.' : 'Titre retiré.');
      load();
      onChange();
    } else fb.error(r.message);
  };
  if (err) return <ErrorBox message={err} onRetry={load} />;
  if (!titles) return <Loading />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-dim">
        Un titre est purement honorifique : il ne change ni votre grade, ni vos permissions, ni vos rôles Discord.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {titles.map((t) => (
          <li
            key={t.key}
            data-rarity={t.rarity}
            data-locked={t.unlocked ? undefined : ''}
            className={`card title-plaque flex items-center justify-between gap-3 p-3 ${t.unlocked ? '' : 'opacity-60'}`}
          >
            <GameIcon id={TITLE_ICON[t.rarity]} size={56} className="title-plaque-art" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t.label}</p>
              <p className="text-sm text-dim">{t.unlocked ? 'Débloqué' : t.hint}</p>
            </div>
            {t.unlocked && (
              <button type="button" className="btn !py-1.5" aria-pressed={t.equipped} onClick={() => void equip(t.equipped ? null : t.key)}>
                {t.equipped ? 'Retirer' : 'Équiper'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Clan({ csrf }: { csrf: string }) {
  const [d, setD] = useState<{
    goals: Goal[];
    cards?: CardMap;
    milestones: { key: string; name: string; rarity: RarityId; at: number; value: number; reached: boolean }[];
    records: { label: string; value: string }[];
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void api<NonNullable<typeof d>>('/api/progression/clan', csrf).then((r) => {
      if (!live) return;
      if (r.ok) setD(r.data);
      else setErr(r.message);
    });
    return () => {
      live = false;
    };
  }, [csrf, tick]);
  const load = () => setTick((t) => t + 1);
  if (err) return <ErrorBox message={err} onRetry={load} />;
  if (!d) return <Loading />;
  return (
    <div className="space-y-8">
      <section className="space-y-3" aria-labelledby="g">
        <h2 id="g" className="sec-title">
          Objectifs en cours et atteints
        </h2>
        {d.goals.length ? (
          <ul className="grid gap-3 lg:grid-cols-2">
            {d.goals.map((g) => (
              <GoalCard key={g.id} g={g} cards={d.cards} />
            ))}
          </ul>
        ) : (
          <Empty>Aucun objectif collectif pour le moment.</Empty>
        )}
      </section>
      <section className="space-y-3" aria-labelledby="m">
        <h2 id="m" className="sec-title">
          Accomplissements collectifs
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {d.milestones.map((m) => (
            <li
              key={m.key}
              className="trophy-card"
              data-locked={!m.reached}
              data-rarity={m.rarity}
              style={{ ['--c' as string]: RARITY_STYLE[m.rarity].glow }}
            >
              <TrophyArt emblem="banner" rarity={m.rarity} locked={!m.reached} size={56} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">{m.name}</p>
                <Bar percent={(m.value / m.at) * 100} label={`${m.name} : ${m.value} sur ${m.at}`} thin />
                <p className="text-xs tabular-nums text-dim">
                  {m.value} / {m.at} · {RARITY_STYLE[m.rarity].label}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">Cumulés depuis le début du comptage ; ils ne sont jamais remis à zéro par un Wipe.</p>
      </section>
      <section className="space-y-2" aria-labelledby="r">
        <h2 id="r" className="sec-title">
          Records du clan
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {d.records.map((r) => (
            <div key={r.label} className="card p-3">
              <dt className="text-xs text-dim">{r.label}</dt>
              <dd className="stat-num mt-1 text-2xl">{r.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ classements, historique, saisons */
function Boards({ csrf, overview }: { csrf: string; overview: Overview }) {
  const [board, setBoard] = useState<(typeof BOARDS)[number][0]>('xp');
  const [d, setD] = useState<BoardResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void api<BoardResult>(`/api/progression/leaderboard?board=${board}`, csrf).then((r) => {
      if (!live) return;
      if (r.ok) setD(r.data);
      else setErr(r.message);
    });
    return () => {
      live = false;
    };
  }, [board, csrf]);
  if (!overview.rankingsEnabled) return <Empty>Les classements sont désactivés par les administrateurs.</Empty>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Classement">
        {BOARDS.filter(([k]) => k !== 'season' || overview.seasonsEnabled).map(([k, l]) => (
          <button key={k} type="button" className="btn !py-1.5" aria-pressed={board === k} onClick={() => setBoard(k)}>
            {l}
          </button>
        ))}
      </div>
      {err && <ErrorBox message={err} />}
      {!d && !err && <Loading />}
      {d && !d.enabled && <Empty>Ce classement n’est pas disponible.</Empty>}
      {d && d.enabled && (
        <>
          {!d.optedIn && (
            <p className="rounded-lg border border-line bg-panel-2 p-3 text-sm text-dim">
              Vous n’apparaissez pas dans les classements : votre progression est privée. Vous pouvez la rendre visible depuis la vue
              d’ensemble.
            </p>
          )}
          {d.rows.length === 0 ? (
            <Empty>Personne n’est encore classé ici.</Empty>
          ) : (
            <ol className="space-y-2">
              {d.rows.map((r) => (
                <li key={r.userId} className={`card flex items-center gap-3 p-3 ${r.me ? 'ring-1 ring-[var(--u)]' : ''}`}>
                  <span className={`stat-num w-9 text-center text-xl ${r.rank <= 3 ? 'u-text' : 'text-dim'}`}>{r.rank}</span>
                  <CardAvatar card={cardOf(d.cards, r.userId)} name={r.name} src={r.avatar} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {r.name}
                      {r.me && <span className="ml-2 text-xs text-dim">(vous)</span>}
                    </p>
                    <p className="truncate text-xs text-dim">
                      <LevelTag card={cardOf(d.cards, r.userId)} level={r.level} />
                      {r.title ? ` · ${r.title}` : ''}
                    </p>
                  </div>
                  <span className="stat-num text-lg tabular-nums">
                    {r.value.toLocaleString('fr-FR')} <span className="text-xs font-normal text-dim">{d.unit}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          {d.me && !d.rows.some((r) => r.me) && (
            <p className="text-sm text-dim">
              Votre position : <strong className="text-fg">{d.me.rank}</strong> ({d.me.value.toLocaleString('fr-FR')} {d.unit}).
            </p>
          )}
          <p className="text-xs text-muted">{d.note}</p>
        </>
      )}
    </div>
  );
}

function History({ csrf }: { csrf: string }) {
  const [items, setItems] = useState<{ at: string; label: string; points: number }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void api<{ items: { at: string; label: string; points: number }[] }>('/api/progression/history', csrf).then((r) => {
      if (r.ok) setItems(r.data.items);
      else setErr(r.message);
    });
  }, [csrf]);
  if (err) return <ErrorBox message={err} />;
  if (!items) return <Loading />;
  if (!items.length) return <Empty>Aucune expérience gagnée pour l’instant.</Empty>;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {items.map((i, n) => (
        <li key={n} className="flex items-center justify-between gap-3 p-3">
          <div>
            <p className="text-sm">{i.label}</p>
            <p className="text-xs text-dim">{formatDate(i.at)}</p>
          </div>
          <span className={`stat-num text-lg tabular-nums ${i.points < 0 ? 'text-signal' : ''}`}>
            {i.points > 0 ? '+' : ''}
            {i.points}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Seasons({ csrf }: { csrf: string }) {
  const [d, setD] = useState<{ enabled: boolean; seasons: Season[]; cards?: CardMap } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void api<{ enabled: boolean; seasons: Season[]; cards?: CardMap }>('/api/progression/seasons', csrf).then((r) => {
      if (r.ok) setD(r.data);
      else setErr(r.message);
    });
  }, [csrf]);
  if (err) return <ErrorBox message={err} />;
  if (!d) return <Loading />;
  if (!d.enabled) return <Empty>Les saisons ne sont pas activées. Vos trophées et votre niveau sont permanents.</Empty>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-dim">
        Une saison est un classement à part : elle ne touche jamais à vos trophées, à votre niveau ni aux finances. Un Wipe ne démarre pas
        de saison tout seul.
      </p>
      {d.seasons.length === 0 ? (
        <Empty>Aucune saison pour l’instant.</Empty>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {d.seasons.map((s) => {
            const theme = seasonTheme(new Date(s.startsAt));
            return (
              <li
                key={s.id}
                className="season-card"
                data-state={s.status}
                style={{ ['--season-scene' as string]: `url(/scenes/${SEASON_SCENE[theme]}.webp)` }}
              >
                <div className="season-num" aria-hidden="true">
                  <GameIcon id={s.status === 'ACTIVE' ? SEASON_ICON : SEASON_EXTRA_ICON.seal} size={32} />
                  <span>Saison</span>
                  <strong>{s.number}</strong>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 font-medium">
                      <GameIcon id={SEASON_SEAL_ICON[theme]} size={36} className="shrink-0" />
                      {s.name}
                    </h3>
                    <span className="chip">{s.status === 'ACTIVE' ? 'En cours' : 'Terminée'}</span>
                  </div>
                  <p className="text-xs text-dim">
                    {formatDate(s.startsAt)}
                    {s.endsAt ? ` → ${formatDate(s.endsAt)}` : ' → sans date de fin'}
                  </p>
                  {s.status === 'ACTIVE' && (
                    <p className="text-sm text-dim">Le classement « Saison » de l’onglet Classements suit cette saison en direct.</p>
                  )}
                  {s.mine && (
                    <p className="text-sm">
                      Votre résultat : <strong>n° {s.mine.rank}</strong>, {s.mine.xp.toLocaleString('fr-FR')} points.
                    </p>
                  )}
                  {s.podium.length > 0 && (
                    <ol className="space-y-1 text-sm text-dim">
                      {s.podium.map((p) => (
                        <li key={p.rank + p.name} className="flex items-center gap-2">
                          <CardAvatar card={cardOf(d.cards, p.userId)} name={p.name} size={28} />
                          <span>
                            {p.rank}. {p.name} — {p.xp.toLocaleString('fr-FR')}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
                {/* Caisse de la saison : récompense de fin de saison selon le trimestre de début (décorative, le texte porte l'information). */}
                <GameIcon
                  id={SEASON_CRATE_ICON[theme]}
                  size={56}
                  className={`season-crate shrink-0 self-center${s.status === 'ACTIVE' ? ' opacity-60' : ''}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ application */
export function ProgressionApp({ initial, csrfToken, initialTab }: { initial: Overview; csrfToken: string; initialTab?: string }) {
  const [o, setO] = useState<Overview>(initial);
  const [tab, setTab] = useState<Tab>(TABS.find(([k]) => k === initialTab)?.[0] ?? 'apercu');
  const anim = useSyncExternalStore(subscribeAnim, readAnim, () => true);
  const [celebrate, setCelebrate] = useState<Overview['celebrate']>(initial.celebrate);
  const tablist = useRef<HTMLDivElement>(null);
  useScrollHints(tablist, '[aria-selected="true"]');

  // Montée de niveau : célébrée UNE fois (puis marquée comme vue côté serveur), jamais en boucle.
  useEffect(() => {
    if (initial.celebrate) {
      void api('/api/progression/seen', csrfToken, { method: 'POST', json: {} });
    }
  }, [initial.celebrate, csrfToken]);

  const refresh = useCallback(async () => {
    const r = await api<Overview>('/api/progression', csrfToken);
    if (r.ok) setO(r.data);
  }, [csrfToken]);

  const setAnimation = (v: boolean) => {
    try {
      localStorage.setItem(ANIM_KEY, v ? 'on' : 'off');
    } catch {
      /* ignoré */
    }
    window.dispatchEvent(new Event(ANIM_EVENT));
  };

  const select = (t: Tab) => {
    setTab(t);
    const url = new URL(window.location.href);
    if (t === 'apercu') url.searchParams.delete('vue');
    else url.searchParams.set('vue', t);
    window.history.replaceState(null, '', url);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex(([k]) => k === tab);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]![0];
      select(n);
      tablist.current?.querySelector<HTMLElement>(`[data-tab="${n}"]`)?.focus();
    }
  };

  if (!o.enabled)
    return (
      <Empty>
        La progression n’est pas encore activée sur ce site. Les administrateurs peuvent l’activer dans la gestion de la progression ; rien
        ne se compte avant.
      </Empty>
    );
  return (
    <div className="space-y-6" data-u="progress">
      {celebrate && anim && (
        <div className="level-celebrate reward-reveal tile" role="status" aria-live="polite">
          <span className="level-up-ring" aria-hidden="true" />
          <GameIcon id={CELEBRATION_ICON.level} size={64} />
          <p className="text-sm text-dim">Montée de niveau</p>
          <p className="level-up-num stat-num text-3xl">
            Niveau {celebrate.toLevel} <span className="text-base font-normal text-dim">(depuis le niveau {celebrate.fromLevel})</span>
          </p>
          <button type="button" className="btn-quiet w-fit text-sm" onClick={() => setCelebrate(null)}>
            Fermer
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div ref={tablist} role="tablist" aria-label="Sections de la progression" className="prog-tabs scroll-rail" onKeyDown={onKey}>
          {TABS.map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`tab-${k}`}
              data-tab={k}
              aria-selected={tab === k}
              aria-controls="prog-panel"
              tabIndex={tab === k ? 0 : -1}
              className="prog-tab"
              onClick={() => select(k)}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-dim">
          <input type="checkbox" checked={anim} onChange={(e) => setAnimation(e.target.checked)} />
          Animations de déblocage
        </label>
      </div>
      <div id="prog-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'apercu' && <Overview_ o={o} csrf={csrfToken} goto={select} onChange={() => void refresh()} />}
        {tab === 'accomplissements' && (
          <Trophies csrf={csrfToken} showcaseKeys={o.showcase.map((s) => s.key)} onShowcase={() => void refresh()} animate={anim} />
        )}
        {tab === 'defis' && <Challenges o={o} />}
        {tab === 'titres' && <Titles csrf={csrfToken} onChange={() => void refresh()} />}
        {tab === 'objectifs' && <Clan csrf={csrfToken} />}
        {tab === 'classements' && <Boards csrf={csrfToken} overview={o} />}
        {tab === 'historique' && <History csrf={csrfToken} />}
        {tab === 'saisons' && <Seasons csrf={csrfToken} />}
      </div>
    </div>
  );
}
