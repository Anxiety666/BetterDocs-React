/**
 * Service d'EL ZOBIUM IDENTITY (phase 13.5). Réutilise PROGRESSION : aucun second système de progression ni de récompenses.
 *
 *  - Les cosmétiques débloqués sont DÉRIVÉS à chaque lecture des accomplissements existants (niveau, trophées, mesures) : aucun
 *    déblocage n'est stocké, donc rétroactif pour les anciens membres, idempotent, et jamais d'écriture dans le registre d'expérience.
 *  - Un cosmétique verrouillé ne s'équipe jamais (contrôle côté serveur, à l'enregistrement ET à l'affichage : une correction
 *    d'accomplissement ou un retrait par l'administration ramène l'élément à sa valeur par défaut, sans erreur).
 *  - Les autres membres ne voient que ce que la fiche de joueur leur montre déjà : même visibilité (« Clan »), même règle financière
 *    (sans le droit financier, tout ce qui se déduit de l'expérience complète ou des contributions retombe sur la valeur par défaut).
 */
import type { PrismaClient } from '@robrun/db';
import { createHash } from 'node:crypto';
import { writeAudit } from '../audit';
import {
  METRICS,
  RARITIES,
  TITLES,
  TITLE_BY_KEY,
  TROPHIES,
  TROPHY_BY_KEY,
  describeTier,
  fillCount,
  trophyFinancial,
} from '../progression/catalog';
import type { MetricKey, Rarity, TitleDef, TrophyDef } from '../progression/catalog';
import { LEVEL_BANDS, levelBand, levelOf } from '../progression/curve';
import { ProgressionError } from '../progression/admin';
import { loadConfig } from '../progression/engine';
import { onUserReconciled } from '../progression/hooks';
import {
  financialEventFilter,
  isFinancialTitle,
  isXpDerivedMetric,
  titleRarity,
  titleUnlocked,
  titleXpDerived,
  userState,
  type UserState,
  type Viewer,
} from '../progression/service';
import {
  ACCENTS,
  BANNERS,
  BIO_MAX,
  DEFAULT_ACCENT,
  DEFAULT_BANNER,
  DEFAULT_FRAME,
  DEFAULT_PREFS,
  DENSITIES,
  FRAMES,
  KIND_LABEL,
  MAX_SHORTCUTS,
  MAX_UNIVERSES,
  OWN_BY_ID,
  OWN_COSMETICS,
  UNIVERSE_IDS,
  fullId,
  shortKey,
  type CosmeticDef,
  type CosmeticKind,
  type IdentityPrefs,
  type UnlockCondition,
} from './catalog';
import { accentView, view, type Appearance, type CardMap } from './view';
import { avatarUrl } from '../discord/snowflake';

const SHOWCASE_MAX = 6;
const NEUTRAL = '#8a8a92';

/** Identifiant opaque et stable (aucun contenu déductible) d'une récompense secrète encore verrouillée. */
function opaqueSecretId(id: string): string {
  return `secret:${createHash('sha256').update(id).digest('hex').slice(0, 12)}`;
}

export class IdentityError extends ProgressionError {}
const conflict = (): IdentityError =>
  new IdentityError(
    'stale',
    'Votre apparence a été modifiée depuis un autre appareil. Rechargez la page pour repartir de la dernière version.',
    409,
  );

// ------------------------------------------------------------------------------------------------------------------ validation
// eslint-disable-next-line no-control-regex -- l'objet de ce motif est de retirer les caractères de contrôle
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\u061c\u2060-\u2064]/g;
const PICTO = /^\p{Extended_Pictographic}$/u;
const MARK = /^\p{M}$/u;
const IGNORABLE = /^\p{Default_Ignorable_Code_Point}$/u;
const KEYCAP_BASE = /^[0-9#*]$/;
const HAN = /^\p{Script=Han}$/u;
const BLANKS = /^[\u2800\u3000\u00a0\u1680\u2000-\u200a\u202f\u205f]$/;
/** Au plus deux signes combinants d'affilée (les accents légitimes en demandent deux) : au-delà, ce sont des empilements abusifs. */
const MAX_MARKS = 2;
/** Au plus quatre jonctions d'émoji par séquence (une famille en utilise trois). */
const MAX_JOINERS = 4;

/**
 * Nettoie les caractères invisibles ou abusifs SANS retirer les légitimes : le sélecteur d'émoji (U+FE0F) n'est conservé que juste
 * après un pictogramme (au plus un), la jonction (U+200D) que ENTRE deux pictogrammes, le drapeau à étiquettes que derrière le
 * pavillon noir, la variation idéographique que derrière un caractère han ; les signes combinants sont plafonnés ; tout le reste de
 * ce qui est invisible (remplisseurs hangul, espace braille, trait d'union conditionnel, étiquettes isolées…) disparaît.
 */
export function stripInvisible(input: string): string {
  const cps = [...input.normalize('NFC')];
  const out: string[] = [];
  let marks = 0;
  let joiners = 0;
  let selector = false;
  let inTags = 0;
  const prev = (): string => out[out.length - 1] ?? '';
  const prevBase = (): string => {
    for (let i = out.length - 1; i >= 0; i--) {
      const c = out[i]!;
      const p = c.codePointAt(0)!;
      if (p === 0xfe0f || p === 0xfe0e || p === 0x200d) continue;
      return c;
    }
    return '';
  };
  for (let n = 0; n < cps.length; n++) {
    const ch = cps[n]!;
    const cp = ch.codePointAt(0)!;
    CONTROL.lastIndex = 0;
    if ((cp !== 0x200d && CONTROL.test(ch)) || BLANKS.test(ch)) {
      out.push(' ');
      marks = 0;
      joiners = 0;
      selector = false;
      inTags = 0;
      continue;
    }
    if (cp === 0xfe0f || cp === 0xfe0e) {
      const base = prevBase();
      if (!selector && (PICTO.test(base) || KEYCAP_BASE.test(base)) && prev() === base) {
        out.push(ch);
        selector = true;
      }
      continue;
    }
    if (cp === 0x200d) {
      const base = prevBase();
      const next = cps[n + 1] ?? '';
      if (joiners < MAX_JOINERS && PICTO.test(base) && PICTO.test(next)) {
        out.push(ch);
        joiners++;
        selector = false;
      }
      continue;
    }
    if (cp >= 0xe0100 && cp <= 0xe01ef) {
      if (HAN.test(prev()) && !selector) {
        out.push(ch);
        selector = true;
      }
      continue;
    }
    if (cp >= 0xe0020 && cp <= 0xe007f) {
      const startsFlag = prevBase().codePointAt(0) === 0x1f3f4 || inTags > 0;
      if (startsFlag && inTags < 8) {
        out.push(ch);
        inTags = cp === 0xe007f ? 0 : inTags + 1;
      }
      continue;
    }
    if (cp === 0x20e3) {
      if (KEYCAP_BASE.test(prevBase()) && prevBase() === (out[out.length - (selector ? 2 : 1)] ?? '')) out.push(ch);
      continue;
    }
    if (IGNORABLE.test(ch)) continue;
    if (MARK.test(ch)) {
      const base = prev();
      if (base === '' || base === ' ' || marks >= MAX_MARKS) continue;
      marks++;
      out.push(ch);
      continue;
    }
    marks = 0;
    selector = false;
    if (!PICTO.test(ch)) joiners = 0;
    out.push(ch);
  }
  return out.join('');
}

/** Présentation personnelle : texte brut, sans lien, sans mention de masse, sans caractère de contrôle, de réorientation du texte ni invisible abusif. */
export function sanitizeBio(raw: unknown): string {
  if (typeof raw !== 'string') throw new IdentityError('bio', 'La présentation doit être un texte.');
  const clean = stripInvisible(raw).replace(/\s+/g, ' ').trim();
  if ([...clean].length > BIO_MAX) throw new IdentityError('bio', `La présentation contient ${BIO_MAX} caractères au plus.`);
  if (/(https?:\/\/|www\.|discord\.gg|discord(app)?\.com\/invite)/i.test(clean))
    throw new IdentityError('bio', 'Les liens ne sont pas autorisés dans la présentation.');
  if (/@(everyone|here)\b|<[@#:&!][^>]*>/i.test(clean))
    throw new IdentityError('bio', 'Les mentions ne sont pas autorisées dans la présentation.');
  return clean;
}

const SHORTCUT = /^\/[a-z0-9][a-z0-9/_-]{0,79}$/;
/** Lecture tolérante (jamais d'erreur sur une valeur ancienne ou altérée) : tout ce qui n'est pas valide est écarté. */
export function parsePrefs(raw: unknown): IdentityPrefs {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const list = (v: unknown, ok: (s: string) => boolean, max: number): string[] =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ok(x)))].slice(0, max) : [];
  return {
    shortcuts: list(o.shortcuts, (s) => SHORTCUT.test(s), MAX_SHORTCUTS),
    universes: list(o.universes, (s) => (UNIVERSE_IDS as readonly string[]).includes(s), MAX_UNIVERSES),
    density: (DENSITIES as readonly unknown[]).includes(o.density) ? (o.density as IdentityPrefs['density']) : DEFAULT_PREFS.density,
    reduceMotion: typeof o.reduceMotion === 'boolean' ? o.reduceMotion : null,
  };
}
/** Écriture stricte : une valeur invalide est refusée (422), jamais silencieusement corrigée. */
export function validatePrefs(input: unknown, base: IdentityPrefs): IdentityPrefs {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new IdentityError('prefs', 'Préférences invalides.');
  const o = input as Record<string, unknown>;
  const next = { ...base };
  if ('shortcuts' in o) {
    if (
      !Array.isArray(o.shortcuts) ||
      o.shortcuts.length > MAX_SHORTCUTS ||
      o.shortcuts.some((s) => typeof s !== 'string' || !SHORTCUT.test(s))
    )
      throw new IdentityError('prefs', `Raccourcis invalides (${MAX_SHORTCUTS} au plus).`);
    next.shortcuts = [...new Set(o.shortcuts as string[])];
  }
  if ('universes' in o) {
    if (
      !Array.isArray(o.universes) ||
      o.universes.length > MAX_UNIVERSES ||
      o.universes.some((s) => typeof s !== 'string' || !(UNIVERSE_IDS as readonly string[]).includes(s))
    )
      throw new IdentityError('prefs', `Univers invalides (${MAX_UNIVERSES} au plus).`);
    next.universes = [...new Set(o.universes as string[])];
  }
  if ('density' in o) {
    if (!(DENSITIES as readonly unknown[]).includes(o.density)) throw new IdentityError('prefs', 'Présentation invalide.');
    next.density = o.density as IdentityPrefs['density'];
  }
  if ('reduceMotion' in o) {
    if (o.reduceMotion !== null && typeof o.reduceMotion !== 'boolean') throw new IdentityError('prefs', 'Réglage d’animation invalide.');
    next.reduceMotion = o.reduceMotion;
  }
  return next;
}

// ------------------------------------------------------------------------------------------------------------------ conditions
interface CondClass {
  financial: boolean;
  xpDerived: boolean;
}
export function conditionClass(c: UnlockCondition): CondClass {
  if (c.kind === 'level') return { financial: false, xpDerived: true };
  if (c.kind === 'metric') return { financial: METRICS[c.metric].financial, xpDerived: isXpDerivedMetric(c.metric) };
  if (c.kind === 'trophy') {
    const d = TROPHY_BY_KEY.get(c.key);
    return d ? { financial: trophyFinancial(d), xpDerived: isXpDerivedMetric(d.metric) } : { financial: false, xpDerived: false };
  }
  return { financial: false, xpDerived: false };
}

export function conditionText(c: UnlockCondition): string {
  switch (c.kind) {
    case 'always':
      return 'Disponible pour tous les membres.';
    case 'level':
      return `Atteindre le niveau ${c.level}.`;
    case 'trophy': {
      const d = TROPHY_BY_KEY.get(c.key);
      return d ? `Trophée « ${d.name} » : ${describeTier(d, c.tier)}` : 'Condition à venir.';
    }
    case 'metric':
      return `${METRICS[c.metric].label} : ${c.at}.`;
    case 'rarity':
      return 'Débloquer un trophée de cette rareté.';
  }
}

interface Evaluation {
  unlocked: boolean;
  value: number | null;
  target: number | null;
  at: Date | null;
  /** Condition invisible pour ce lecteur (financière ou déduite de l'expérience complète) : traitée comme verrouillée. */
  hidden: boolean;
}
const RARITY_OF_TIER = (def: TrophyDef, tier: number): Rarity => def.tiers[tier - 1]?.rarity ?? 'COMMON';

export function evaluate(c: UnlockCondition, st: UserState, full: boolean): Evaluation {
  const cls = conditionClass(c);
  if (!full && (cls.financial || cls.xpDerived)) return { unlocked: false, value: null, target: null, at: null, hidden: true };
  const active = st.awards.filter((a) => !a.revokedAt);
  const none = { value: null, target: null, at: null, hidden: false };
  switch (c.kind) {
    case 'always':
      return { unlocked: true, ...none };
    case 'level': {
      const lvl = levelOf(full ? st.xpTotal : st.xpPublic);
      return { unlocked: lvl >= c.level, value: lvl, target: c.level, at: null, hidden: false };
    }
    case 'trophy': {
      const def = TROPHY_BY_KEY.get(c.key);
      const got = active.filter((a) => a.trophyKey === c.key && a.tier >= c.tier);
      const at = got.length ? new Date(Math.min(...got.map((a) => a.awardedAt.getTime()))) : null;
      return {
        unlocked: got.length > 0,
        value: def ? st.facts[def.metric] : null,
        target: def?.tiers[c.tier - 1]?.at ?? null,
        at,
        hidden: false,
      };
    }
    case 'metric': {
      const v = st.facts[c.metric];
      return { unlocked: v >= c.at, value: v, target: c.at, at: null, hidden: false };
    }
    case 'rarity': {
      const got = active.filter((a) => {
        const d = TROPHY_BY_KEY.get(a.trophyKey);
        if (!d || (!full && (trophyFinancial(d) || isXpDerivedMetric(d.metric)))) return false;
        return RARITY_OF_TIER(d, a.tier) === c.rarity;
      });
      const at = got.length ? new Date(Math.min(...got.map((a) => a.awardedAt.getTime()))) : null;
      return { unlocked: got.length > 0, ...none, at };
    }
  }
}

// ------------------------------------------------------------------------------------------------------------------ vues
export interface CosmeticDto {
  id: string;
  kind: CosmeticKind;
  label: string;
  description: string;
  rarity: Rarity;
  locked: boolean;
  secret: boolean;
  /** Équipé (cadre, bannière, couleur, titre) ou en vitrine (trophée). */
  equipped: boolean;
  equippable: boolean;
  /** Retiré par l'administration : visible dans la collection, plus équipable. */
  retired: boolean;
  unlockedAt: string | null;
  /** Condition réelle (absente pour une récompense secrète verrouillée). */
  condition: string | null;
  progress: { value: number; target: number; percent: number } | null;
  icon: string | null;
  tint: string;
  frameStyle: string | null;
  /** Cadres à anneau illustré : ouverture centrale (fraction de la largeur). */
  hole: number | null;
  scene: string | null;
  position: string | null;
  /** Chemin d'une page où progresser, si la mesure en possède un (jamais pour un secret). */
  hint: string | null;
}

interface Entry {
  def: CosmeticDef;
  equippable: boolean;
  /** Pour les trophées : palier actuel et rareté du meilleur palier. */
  trophy?: TrophyDef;
}

const rarityOfLevel = (lvl: number): Rarity =>
  lvl >= 75 ? 'LEGENDARY' : lvl >= 50 ? 'EPIC' : lvl >= 25 ? 'RARE' : lvl >= 10 ? 'UNCOMMON' : 'COMMON';
const titleToDef = (t: TitleDef): CosmeticDef => ({
  id: `title:${t.key}`,
  kind: 'title',
  label: t.label,
  description: t.hint,
  rarity: titleRarity(t),
  condition: t.condition,
  secret: t.secret,
  tint: NEUTRAL,
});
const emblemDefs = (): CosmeticDef[] =>
  LEVEL_BANDS.map((b, i) => ({
    id: `emblem:${i}`,
    kind: 'emblem' as const,
    label: `Écusson ${b.name}`,
    description: `L’écusson affiché à côté de votre niveau, dès le niveau ${b.from}. Il se porte automatiquement.`,
    rarity: rarityOfLevel(b.from),
    condition: b.from <= 1 ? ({ kind: 'always' } as const) : ({ kind: 'level', level: b.from } as const),
    tint: NEUTRAL,
  }));
const medalDefs = (): CosmeticDef[] =>
  RARITIES.map((r) => ({
    id: `medal:${r.toLowerCase()}`,
    kind: 'medal' as const,
    label: `Médaille ${RARITY_NAME[r]}`,
    description: `Remise au premier trophée de rareté « ${RARITY_NAME[r]} » obtenu. Elle se porte automatiquement.`,
    rarity: r,
    condition: { kind: 'rarity', rarity: r } as const,
    tint: NEUTRAL,
  }));
const RARITY_NAME: Record<Rarity, string> = {
  COMMON: 'commune',
  UNCOMMON: 'peu commune',
  RARE: 'rare',
  EPIC: 'épique',
  LEGENDARY: 'légendaire',
};
const trophyDef = (t: TrophyDef): CosmeticDef => ({
  id: `trophy:${t.key}`,
  kind: 'trophy',
  label: t.name,
  description: fillCount(t.description, t.tiers[0]!.at),
  rarity: t.tiers[t.tiers.length - 1]!.rarity,
  condition: { kind: 'trophy', key: t.key, tier: 1 },
  secret: t.secret,
  tint: NEUTRAL,
});

/** Tout le catalogue visible par ce lecteur (les éléments financiers n'existent pas pour qui n'a pas le droit de les voir). */
function entries(canFinance: boolean): Entry[] {
  const out: Entry[] = [];
  for (const d of OWN_COSMETICS) out.push({ def: d, equippable: d.kind === 'frame' || d.kind === 'banner' || d.kind === 'accent' });
  for (const t of TITLES) if (canFinance || !isFinancialTitle(t)) out.push({ def: titleToDef(t), equippable: true });
  for (const d of emblemDefs()) out.push({ def: d, equippable: false });
  for (const d of medalDefs()) out.push({ def: d, equippable: false });
  for (const t of TROPHIES) if (canFinance || !trophyFinancial(t)) out.push({ def: trophyDef(t), equippable: false, trophy: t });
  return out.filter((e) => canFinance || !conditionClass(e.def.condition).financial);
}

/** Un élément retiré par l'administration ne peut plus être équipé, quelle que soit la route (ex. l'ancienne route des titres). */
export async function isCosmeticDisabled(prisma: PrismaClient, id: string): Promise<boolean> {
  return (await disabledSet(prisma)).has(id);
}
async function disabledSet(prisma: PrismaClient): Promise<Set<string>> {
  const rows = await prisma.identityCosmeticOverride.findMany({ where: { disabled: true }, select: { key: true } });
  return new Set(rows.map((r) => r.key));
}

export interface IdentityRow {
  version: number;
  bannerKey: string | null;
  frameKey: string | null;
  accentKey: string | null;
  bio: string;
  prefs: IdentityPrefs;
}
const EMPTY_ROW: IdentityRow = { version: 0, bannerKey: null, frameKey: null, accentKey: null, bio: '', prefs: DEFAULT_PREFS };
async function loadRow(prisma: PrismaClient, userId: string): Promise<IdentityRow> {
  const r = await prisma.identityProfile.findUnique({ where: { userId } });
  return r
    ? { version: r.version, bannerKey: r.bannerKey, frameKey: r.frameKey, accentKey: r.accentKey, bio: r.bio, prefs: parsePrefs(r.prefs) }
    : EMPTY_ROW;
}

export interface Equipped {
  frame: string;
  banner: string;
  accent: string;
  title: string | null;
  showcase: string[];
}

/** Élément équipé EFFECTIF : valeur choisie si elle est encore débloquée et non retirée, sinon valeur par défaut. */
function effective(
  kind: 'frame' | 'banner' | 'accent',
  key: string | null,
  fallback: string,
  st: UserState,
  full: boolean,
  off: Set<string>,
): string {
  const cid = fullId(kind, key, fallback);
  const def = OWN_BY_ID.get(cid);
  if (!def || off.has(cid)) return fallback;
  return evaluate(def.condition, st, full).unlocked ? cid : fallback;
}

export interface Collection {
  items: CosmeticDto[];
  equipped: Equipped;
  version: number;
  bio: string;
  prefs: IdentityPrefs;
  counts: Record<CosmeticKind, { unlocked: number; total: number }>;
  labels: Record<CosmeticKind, string>;
  enabled: boolean;
}

function toDto(e: Entry, st: UserState, full: boolean, equippedIds: Set<string>, off: Set<string>, showcase: Set<string>): CosmeticDto {
  const d = e.def;
  let ev = evaluate(d.condition, st, full);
  let unlocked = ev.unlocked;
  let rarity = d.rarity;
  let description = d.description;
  let condition: string | null = conditionText(d.condition);
  let progress: CosmeticDto['progress'] = null;
  let hint: string | null = null;
  if (e.trophy) {
    const mine = st.awards.filter((a) => a.trophyKey === e.trophy!.key && !a.revokedAt);
    const tier = mine.reduce((m, a) => Math.max(m, a.tier), 0);
    unlocked = tier > 0;
    if (unlocked) {
      rarity = RARITY_OF_TIER(e.trophy, tier);
      description = describeTier(e.trophy, tier);
      ev = { ...ev, unlocked: true, at: new Date(Math.min(...mine.map((a) => a.awardedAt.getTime()))) };
    }
    const next = e.trophy.tiers[tier];
    condition = next ? `Palier ${tier + 1} : ${describeTier(e.trophy, tier + 1)}` : 'Tous les paliers sont obtenus.';
    if (next) ev = { ...ev, value: st.facts[e.trophy.metric], target: next.at };
    hint = null;
  }
  const secretLocked = !!d.secret && !unlocked;
  if (!unlocked && ev.target && ev.value !== null && ev.target > 0 && !secretLocked) {
    const prevTarget =
      e.trophy && st.awards.filter((a) => a.trophyKey === e.trophy!.key && !a.revokedAt).reduce((m, a) => Math.max(m, a.tier), 0) > 0
        ? e.trophy.tiers[
            st.awards.filter((a) => a.trophyKey === e.trophy!.key && !a.revokedAt).reduce((m, a) => Math.max(m, a.tier), 0) - 1
          ]!.at
        : 0;
    const span = Math.max(1, ev.target - prevTarget);
    progress = {
      value: ev.value,
      target: ev.target,
      percent: Math.max(0, Math.min(99, Math.round(((Math.min(ev.value, ev.target) - prevTarget) / span) * 100))),
    };
  }
  const retired = off.has(d.id);
  void hint;
  return {
    // Une récompense secrète verrouillée n'expose pas son identifiant technique (`trophy:<clé>` révélerait son contenu).
    id: secretLocked ? opaqueSecretId(d.id) : d.id,
    kind: d.kind,
    label: secretLocked ? 'Récompense secrète' : d.label,
    description: secretLocked ? 'Les conditions sont cachées. À vous de les découvrir.' : description,
    rarity: secretLocked ? 'COMMON' : rarity,
    locked: !unlocked,
    secret: !!d.secret,
    equipped: e.equippable ? equippedIds.has(d.id) : d.kind === 'trophy' ? showcase.has(d.id.slice(7)) : false,
    equippable: e.equippable && unlocked && !retired,
    retired,
    unlockedAt: unlocked && ev.at ? ev.at.toISOString() : null,
    condition: secretLocked ? null : condition,
    progress,
    icon: secretLocked ? null : (d.icon ?? null),
    tint: secretLocked ? NEUTRAL : d.tint,
    frameStyle: secretLocked ? null : (d.frameStyle ?? null),
    hole: secretLocked ? null : (d.hole ?? null),
    scene: secretLocked ? null : (d.scene ?? null),
    position: d.position ?? null,
    hint: null,
  };
}

/** Collection personnelle : tout le catalogue, avec l'état de déblocage réel du membre. Aucune écriture. */
export async function getCollection(prisma: PrismaClient, viewer: Viewer, now: Date = new Date()): Promise<Collection | null> {
  const cfg = await loadConfig(prisma);
  const labels = KIND_LABEL;
  const st = await userState(prisma, viewer.userId, now, cfg, { readOnly: viewer.readOnly });
  const [row, prof, off] = await Promise.all([
    loadRow(prisma, viewer.userId),
    prisma.progressionProfile.findUnique({ where: { userId: viewer.userId }, select: { equippedTitle: true, showcase: true } }),
    disabledSet(prisma),
  ]);
  const empty = (kind: CosmeticKind) => [kind, { unlocked: 0, total: 0 }] as const;
  const zero = Object.fromEntries((Object.keys(labels) as CosmeticKind[]).map(empty)) as Collection['counts'];
  if (!cfg.enabled || !st) {
    return {
      items: [],
      equipped: { frame: DEFAULT_FRAME, banner: DEFAULT_BANNER, accent: DEFAULT_ACCENT, title: null, showcase: [] },
      version: row.version,
      bio: row.bio,
      prefs: row.prefs,
      counts: zero,
      labels,
      enabled: false,
    };
  }
  const full = true; // sa propre collection : l'expérience complète du membre lui-même
  const frame = effective('frame', row.frameKey, DEFAULT_FRAME, st, full, off);
  const banner = effective('banner', row.bannerKey, DEFAULT_BANNER, st, full, off);
  const accent = effective('accent', row.accentKey, DEFAULT_ACCENT, st, full, off);
  const titleDef = prof?.equippedTitle ? TITLE_BY_KEY.get(prof.equippedTitle) : undefined;
  const titleOk = !!titleDef && titleUnlocked(titleDef, st) && (viewer.canFinance || !isFinancialTitle(titleDef));
  const showcase = (prof?.showcase ?? []).filter((k) => st.awards.some((a) => a.trophyKey === k && !a.revokedAt));
  const equippedIds = new Set([frame, banner, accent, titleOk ? `title:${titleDef.key}` : '']);
  const showSet = new Set(showcase);
  const items = entries(viewer.canFinance).map((e) => toDto(e, st, full, equippedIds, off, showSet));
  const counts = zero;
  for (const it of items) {
    if (it.secret && it.locked) continue; // les secrets non découverts ne comptent pas : le total ne révèle pas leur nombre
    counts[it.kind].total++;
    if (!it.locked) counts[it.kind].unlocked++;
  }
  return {
    items,
    equipped: { frame, banner, accent, title: titleOk ? titleDef.key : null, showcase },
    version: row.version,
    bio: row.bio,
    prefs: row.prefs,
    counts,
    labels,
    enabled: true,
  };
}

// ------------------------------------------------------------------------------------------------------------------ enregistrement
export interface SaveInput {
  expectedVersion: number;
  banner?: string | null;
  frame?: string | null;
  accent?: string | null;
  title?: string | null;
  showcase?: string[];
  bio?: string;
  prefs?: unknown;
}

function pick(kind: 'frame' | 'banner' | 'accent', value: unknown, st: UserState, off: Set<string>): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new IdentityError(kind, 'Élément invalide.');
  const def = OWN_BY_ID.get(value);
  if (def?.kind !== kind) throw new IdentityError(kind, 'Élément inconnu.');
  // Le même message pour « verrouillé », « retiré » : aucune information supplémentaire sur une récompense secrète.
  if (off.has(def.id) || !evaluate(def.condition, st, true).unlocked) throw new IdentityError(kind, 'Cet élément n’est pas débloqué.', 403);
  return shortKey(def.id);
}

/**
 * Enregistre l'apparence d'un membre (le sien uniquement : l'identifiant vient de la session, jamais de la requête).
 * Tout est validé AVANT l'écriture ; l'écriture est atomique et refusée (409) si la version a changé entre-temps.
 */
export async function saveIdentity(
  prisma: PrismaClient,
  viewer: Viewer,
  input: SaveInput,
  now: Date = new Date(),
): Promise<{ version: number }> {
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) throw new IdentityError('version', 'Version invalide.');
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled) throw new IdentityError('disabled', 'PROGRESSION n’est pas activée.', 409);
  const st = await userState(prisma, viewer.userId, now, cfg);
  if (!st) throw new IdentityError('state', 'Profil introuvable.', 404);
  const off = await disabledSet(prisma);
  const row = await loadRow(prisma, viewer.userId);
  const data: { bannerKey?: string | null; frameKey?: string | null; accentKey?: string | null; bio?: string; prefs?: object } = {};
  if (input.banner !== undefined) data.bannerKey = pick('banner', input.banner, st, off);
  if (input.frame !== undefined) data.frameKey = pick('frame', input.frame, st, off);
  if (input.accent !== undefined) data.accentKey = pick('accent', input.accent, st, off);
  if (input.bio !== undefined) data.bio = sanitizeBio(input.bio);
  if (input.prefs !== undefined) data.prefs = validatePrefs(input.prefs, row.prefs);
  let title: string | null | undefined;
  if (input.title !== undefined) {
    title = input.title;
    if (title !== null) {
      const def = typeof title === 'string' ? TITLE_BY_KEY.get(title) : undefined;
      if (!def || off.has(`title:${def.key}`) || !titleUnlocked(def, st) || (!viewer.canFinance && isFinancialTitle(def)))
        throw new IdentityError('title', 'Ce titre n’est pas débloqué.', 403);
    }
  }
  let showcase: string[] | undefined;
  if (input.showcase !== undefined) {
    if (!Array.isArray(input.showcase)) throw new IdentityError('showcase', 'Vitrine invalide.');
    showcase = [...new Set(input.showcase.map(String))];
    if (showcase.length > SHOWCASE_MAX) throw new IdentityError('showcase', `La vitrine contient ${SHOWCASE_MAX} trophées au plus.`);
    for (const k of showcase) {
      const d = TROPHY_BY_KEY.get(k);
      const owned = st.awards.some((a) => a.trophyKey === k && !a.revokedAt);
      if (!d || !owned || (!viewer.canFinance && trophyFinancial(d))) throw new IdentityError('showcase', 'Trophée non débloqué.', 403);
    }
  }
  const next = await prisma.$transaction(async (tx) => {
    let version: number;
    if (input.expectedVersion === 0) {
      const created = await tx.identityProfile.createMany({
        data: [{ userId: viewer.userId, version: 1, ...data, prefs: data.prefs ?? DEFAULT_PREFS }],
        skipDuplicates: true,
      });
      if (created.count !== 1) throw conflict();
      version = 1;
    } else {
      const upd = await tx.identityProfile.updateMany({
        where: { userId: viewer.userId, version: input.expectedVersion },
        data: { ...data, version: { increment: 1 } },
      });
      if (upd.count !== 1) throw conflict();
      version = input.expectedVersion + 1;
    }
    if (title !== undefined || showcase !== undefined) {
      const patch: { equippedTitle?: string | null; showcase?: string[] } = {};
      if (title !== undefined) patch.equippedTitle = title;
      if (showcase !== undefined) patch.showcase = showcase;
      await tx.progressionProfile.upsert({ where: { userId: viewer.userId }, create: { userId: viewer.userId, ...patch }, update: patch });
    }
    return version;
  });
  return { version: next };
}

/**
 * Retire de la base tout élément équipé devenu indisponible (accomplissement corrigé ou révoqué, élément retiré par l'administration,
 * trophée de vitrine perdu) : « aucun cosmétique verrouillé ne reste équipé ». Appelé après chaque réconciliation d'expérience.
 * La version est incrémentée, donc un atelier resté ouvert reçoit un 409 `stale` au lieu d'écraser la correction.
 * Renvoie la liste des éléments retirés (identifiants seulement).
 */
export async function reconcileEquipped(prisma: PrismaClient, userId: string, now: Date = new Date(), attempt = 0): Promise<string[]> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled) return [];
  const [row, prof] = await Promise.all([
    prisma.identityProfile.findUnique({ where: { userId }, select: { version: true, bannerKey: true, frameKey: true, accentKey: true } }),
    prisma.progressionProfile.findUnique({ where: { userId }, select: { equippedTitle: true, showcase: true } }),
  ]);
  if (!row && !prof?.equippedTitle && !(prof?.showcase.length ?? 0)) return [];
  const st = await userState(prisma, userId, now, cfg);
  if (!st) return [];
  const off = await disabledSet(prisma);
  const removed: string[] = [];
  const data: { bannerKey?: null; frameKey?: null; accentKey?: null } = {};
  if (row) {
    for (const [kind, key, field] of [
      ['frame', row.frameKey, 'frameKey'],
      ['banner', row.bannerKey, 'bannerKey'],
      ['accent', row.accentKey, 'accentKey'],
    ] as const) {
      if (!key) continue;
      const cid = fullId(kind, key, '');
      const def = OWN_BY_ID.get(cid);
      if (!def || off.has(cid) || !evaluate(def.condition, st, true).unlocked) {
        data[field] = null;
        removed.push(cid);
      }
    }
  }
  const patch: { equippedTitle?: null; showcase?: string[] } = {};
  const title = prof?.equippedTitle ? TITLE_BY_KEY.get(prof.equippedTitle) : undefined;
  if (prof?.equippedTitle && (!title || off.has(`title:${title.key}`) || !titleUnlocked(title, st))) {
    patch.equippedTitle = null;
    removed.push(`title:${prof.equippedTitle}`);
  }
  const kept = (prof?.showcase ?? []).filter((k) => st.awards.some((a) => a.trophyKey === k && !a.revokedAt));
  if (prof && kept.length !== prof.showcase.length) {
    patch.showcase = kept;
    removed.push(...prof.showcase.filter((k) => !kept.includes(k)).map((k) => `trophy:${k}`));
  }
  if (!removed.length) return [];
  // Une sauvegarde concurrente change la version : l'écriture gardée ne touche alors aucune ligne. On relit et on recommence
  // (au plus 3 reprises) au lieu de laisser un élément retiré en base ; l'affichage retombait déjà sur le défaut.
  const stale = await prisma.$transaction(async (tx) => {
    let missed = false;
    if (row && Object.keys(data).length) {
      const u = await tx.identityProfile.updateMany({
        where: { userId, version: row.version },
        data: { ...data, version: { increment: 1 } },
      });
      missed = u.count === 0;
    }
    if (!missed && Object.keys(patch).length) await tx.progressionProfile.update({ where: { userId }, data: patch });
    return missed;
  });
  if (stale && attempt < 3) return reconcileEquipped(prisma, userId, now, attempt + 1);
  return removed;
}
onUserReconciled(async (prisma, userId) => {
  await reconcileEquipped(prisma, userId);
});

/** « Revenir à l'apparence par défaut » : cadre, bannière, couleur et titre ; la vitrine, la présentation et les préférences restent. */
export async function resetAppearance(
  prisma: PrismaClient,
  viewer: Viewer,
  expectedVersion: number,
  now: Date = new Date(),
): Promise<{ version: number }> {
  return saveIdentity(prisma, viewer, { expectedVersion, banner: null, frame: null, accent: null, title: null }, now);
}

/** Préférences : fusion atomique avec reprise en cas de modification concurrente (deux appareils). */
export async function savePrefs(prisma: PrismaClient, userId: string, patch: unknown): Promise<{ prefs: IdentityPrefs; version: number }> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await loadRow(prisma, userId);
    const prefs = validatePrefs(patch, row.prefs);
    if (row.version === 0) {
      const c = await prisma.identityProfile.createMany({
        data: [{ userId, version: 1, prefs: { ...prefs } }],
        skipDuplicates: true,
      });
      if (c.count === 1) return { prefs, version: 1 };
    } else {
      const u = await prisma.identityProfile.updateMany({
        where: { userId, version: row.version },
        data: { prefs: { ...prefs }, version: { increment: 1 } },
      });
      if (u.count === 1) return { prefs, version: row.version + 1 };
    }
  }
  throw conflict();
}
export async function getPrefs(prisma: PrismaClient, userId: string): Promise<{ prefs: IdentityPrefs; version: number }> {
  const r = await loadRow(prisma, userId);
  return { prefs: r.prefs, version: r.version };
}

// ------------------------------------------------------------------------------------------------------------------ affichage public
export { DEFAULT_APPEARANCE, DEFAULT_CARD, type Appearance, type CardLite, type CardMap, type CosmeticView } from './view';

/** Apparence d'un membre pour UN lecteur, à partir de l'état déjà calculé (fiche de joueur). L'appelant a déjà contrôlé la visibilité. */
export async function appearanceFor(prisma: PrismaClient, st: UserState, targetUserId: string, full: boolean): Promise<Appearance> {
  const [row, off] = await Promise.all([loadRow(prisma, targetUserId), disabledSet(prisma)]);
  return {
    frame: view(effective('frame', row.frameKey, DEFAULT_FRAME, st, full, off)),
    banner: view(effective('banner', row.bannerKey, DEFAULT_BANNER, st, full, off)),
    accent: accentView(effective('accent', row.accentKey, DEFAULT_ACCENT, st, full, off)),
    bio: row.bio,
  };
}

/** Lecture en LOT (niveaux et trophées) partagée par les listes : coût indépendant de la taille du clan. */
const METRIC_RECOMPUTE_CAP = 150;
async function loadBatch(prisma: PrismaClient, viewer: Viewer, ids: string[], includeBio = false) {
  const fin = await financialEventFilter(prisma);
  const [rows, off, awards, pub, tot] = await Promise.all([
    // Colonnes explicites : le rôle PostgreSQL du bot n'a le droit de lire QUE ces colonnes (jamais la présentation ni les préférences).
    prisma.identityProfile.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, bannerKey: true, frameKey: true, accentKey: true },
    }),
    disabledSet(prisma),
    prisma.trophyAward.findMany({ where: { userId: { in: ids }, revokedAt: null }, select: { userId: true, trophyKey: true, tier: true } }),
    prisma.xpEvent.groupBy({ by: ['userId'], where: { userId: { in: ids }, ...fin }, _sum: { points: true } }),
    viewer.canFinance || ids.includes(viewer.userId)
      ? prisma.xpEvent.groupBy({
          by: ['userId'],
          where: { userId: { in: viewer.canFinance ? ids : [viewer.userId] } },
          _sum: { points: true },
        })
      : Promise.resolve([] as { userId: string; _sum: { points: number | null } }[]),
  ]);
  const byUser = new Map(rows.map((r) => [r.userId, r]));
  const bios = new Map<string, string>();
  if (includeBio) {
    const b = await prisma.identityProfile.findMany({ where: { userId: { in: ids } }, select: { userId: true, bio: true } });
    for (const x of b) bios.set(x.userId, x.bio);
  }
  const pubXp = new Map(pub.map((p) => [p.userId, Math.max(0, p._sum.points ?? 0)]));
  const totXp = new Map(tot.map((p) => [p.userId, Math.max(0, p._sum.points ?? 0)]));
  const awardsBy = new Map<string, { trophyKey: string; tier: number }[]>();
  for (const a of awards) (awardsBy.get(a.userId) ?? awardsBy.set(a.userId, []).get(a.userId)!).push(a);
  const xpOf = (uid: string): { xp: number; full: boolean } => {
    const full = viewer.canFinance || uid === viewer.userId;
    return { xp: full ? (totXp.get(uid) ?? 0) : (pubXp.get(uid) ?? 0), full };
  };
  // Mesures : recalculées (phase 13.5.1) pour les seuls membres qui portent un élément conditionné par une mesure ; l'enregistrement
  // persistant (`reconcileEquipped`) retire déjà ces éléments à chaque correction, ceci est un second filet à l'affichage.
  const needFacts: string[] = [];
  for (const r of rows) {
    const chosen = [
      fullId('frame', r.frameKey, DEFAULT_FRAME),
      fullId('banner', r.bannerKey, DEFAULT_BANNER),
      fullId('accent', r.accentKey, DEFAULT_ACCENT),
    ];
    if (chosen.some((cid) => OWN_BY_ID.get(cid)?.condition.kind === 'metric')) needFacts.push(r.userId);
  }
  const cfg = needFacts.length ? await loadConfig(prisma) : null;
  const facts = new Map<string, Record<MetricKey, number>>();
  const now = new Date();
  for (const uid of needFacts.slice(0, METRIC_RECOMPUTE_CAP)) {
    const st = await userState(prisma, uid, now, cfg ?? undefined, { readOnly: viewer.readOnly });
    if (st) facts.set(uid, st.facts);
  }
  const allowed = (def: { condition: UnlockCondition }, uid: string): boolean => {
    const { xp, full } = xpOf(uid);
    const cls = conditionClass(def.condition);
    if (!full && (cls.financial || cls.xpDerived)) return false;
    const cond = def.condition;
    if (cond.kind === 'always') return true;
    if (cond.kind === 'level') return levelOf(xp) >= cond.level;
    if (cond.kind === 'trophy') return (awardsBy.get(uid) ?? []).some((a) => a.trophyKey === cond.key && a.tier >= cond.tier);
    if (cond.kind === 'rarity')
      return (awardsBy.get(uid) ?? []).some((a) => {
        const d = TROPHY_BY_KEY.get(a.trophyKey);
        return !!d && (full || (!trophyFinancial(d) && !isXpDerivedMetric(d.metric))) && RARITY_OF_TIER(d, a.tier) === cond.rarity;
      });
    // Mesure : valeur recalculée ; au-delà du plafond de recalcul, on s'en remet à l'enregistrement (nettoyé à chaque réconciliation).
    const f = facts.get(uid);
    return f ? f[cond.metric] >= cond.at : needFacts.indexOf(uid) >= METRIC_RECOMPUTE_CAP;
  };
  return { byUser, bios, off, allowed, xpOf };
}
type Batch = Awaited<ReturnType<typeof loadBatch>>;
function appearanceOf(b: Batch, uid: string, includeBio: boolean): Appearance {
  const r = b.byUser.get(uid);
  const choose = (kind: 'frame' | 'banner' | 'accent', key: string | null | undefined, fb: string): string => {
    const cid = fullId(kind, key, fb);
    const d = OWN_BY_ID.get(cid);
    return d && !b.off.has(cid) && b.allowed(d, uid) ? cid : fb;
  };
  return {
    frame: view(choose('frame', r?.frameKey, DEFAULT_FRAME)),
    banner: view(choose('banner', r?.bannerKey, DEFAULT_BANNER)),
    accent: accentView(choose('accent', r?.accentKey, DEFAULT_ACCENT)),
    bio: includeBio ? (b.bios.get(uid) ?? '') : '',
  };
}

/**
 * Apparence de plusieurs membres sans recalculer l'état de chacun. Sans le droit financier, tout ce qui se déduit de l'expérience
 * complète ou des contributions retombe sur la valeur par défaut. Le lecteur voit sa propre ligne en entier.
 * L'appelant ne passe QUE des membres dont la fiche est visible pour ce lecteur.
 */
export async function appearancesFor(
  prisma: PrismaClient,
  viewer: Viewer,
  userIds: string[],
  opts: { includeBio?: boolean } = {},
): Promise<Map<string, Appearance>> {
  const out = new Map<string, Appearance>();
  const ids = [...new Set(userIds)].slice(0, 500);
  if (!ids.length) return out;
  const b = await loadBatch(prisma, viewer, ids, !!opts.includeBio);
  for (const uid of ids) out.set(uid, appearanceOf(b, uid, !!opts.includeBio));
  return out;
}

export interface MiniCard {
  appearance: Appearance;
  level: number;
  bandIndex: number;
  title: string | null;
}
/**
 * Cartes compactes (annuaire, escouades, opérations) : uniquement les membres dont la fiche est visible pour ce lecteur
 * (visibilité « Clan », encore présents sur le serveur, ou le lecteur lui-même), avec les mêmes règles financières que la fiche de joueur.
 * Les autres n'apparaissent pas dans le résultat : l'appelant affiche alors la carte par défaut, sans niveau.
 */
export async function miniCardsFor(prisma: PrismaClient, viewer: Viewer, userIds: string[]): Promise<Map<string, MiniCard>> {
  const out = new Map<string, MiniCard>();
  const ids = [...new Set(userIds)].slice(0, 500);
  if (!ids.length) return out;
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled) return out;
  const [profiles, present] = await Promise.all([
    prisma.progressionProfile.findMany({
      where: { userId: { in: ids }, OR: [{ visibility: 'CLAN' }, { userId: viewer.userId }] },
      select: { userId: true, equippedTitle: true },
    }),
    prisma.user.findMany({ where: { id: { in: ids }, OR: [{ inGuild: true }, { id: viewer.userId }] }, select: { id: true } }),
  ]);
  const here = new Set(present.map((u) => u.id));
  const visible = profiles.filter((p) => here.has(p.userId));
  if (!visible.length) return out;
  const b = await loadBatch(
    prisma,
    viewer,
    visible.map((p) => p.userId),
  );
  for (const p of visible) {
    const { xp, full } = b.xpOf(p.userId);
    const level = levelOf(xp);
    const def = p.equippedTitle ? TITLE_BY_KEY.get(p.equippedTitle) : undefined;
    const titleOk =
      !!def &&
      !b.off.has(`title:${def.key}`) &&
      b.allowed({ condition: def.condition }, p.userId) &&
      (full || (!isFinancialTitle(def) && !titleXpDerived(def)));
    out.set(p.userId, {
      appearance: appearanceOf(b, p.userId, false),
      level,
      bandIndex: levelBand(level).index,
      title: titleOk ? def.label : null,
    });
  }
  return out;
}

/**
 * Cartes compactes pour les listes de TOUTES les pages (classements, podiums, escouades, composition, participants, objectifs) :
 * mêmes règles de visibilité et de confidentialité que `miniCardsFor` (membres « Clan », présents sur le serveur, ou le lecteur lui-même ;
 * règle financière). Un membre absent du résultat s'affiche avec la carte neutre. L'adresse de l'avatar contient l'identifiant Discord :
 * elle n'est donnée qu'à qui peut déjà consulter les membres (`withAvatars`).
 */
export async function cardsFor(
  prisma: PrismaClient,
  viewer: Viewer,
  userIds: string[],
  opts: { withAvatars?: boolean } = {},
): Promise<CardMap> {
  const mini = await miniCardsFor(prisma, viewer, userIds);
  const out: CardMap = {};
  if (!mini.size) return out;
  const avatars = new Map<string, string>();
  if (opts.withAvatars) {
    const users = await prisma.user.findMany({
      where: { id: { in: [...mini.keys()] } },
      select: { id: true, discordId: true, avatar: true },
    });
    for (const u of users) avatars.set(u.id, avatarUrl(u.discordId, u.avatar, 64));
  }
  for (const [uid, m] of mini) {
    out[uid] = {
      frame: m.appearance.frame,
      accent: { id: m.appearance.accent.id, tint: m.appearance.accent.tint },
      level: m.level,
      bandIndex: m.bandIndex,
      title: m.title,
      ...(opts.withAvatars ? { avatarUrl: avatars.get(uid) ?? null } : {}),
    };
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------ administration
export interface AdminCosmetic {
  id: string;
  kind: CosmeticKind;
  label: string;
  rarity: Rarity;
  condition: string;
  secret: boolean;
  disabled: boolean;
  equippedBy: number;
  icon: string | null;
  tint: string;
}
export interface AdminOverview {
  catalogue: AdminCosmetic[];
  /** Récompenses secrètes non listées faute du droit de les gérer. */
  hiddenSecrets: number;
  stats: {
    members: number;
    withIdentity: number;
    withBio: number;
    byKind: Record<string, Record<string, number>>;
    density: Record<string, number>;
    reduceMotion: { on: number; off: number; system: number };
  };
  /** Cosmétiques jamais équipés par personne (anonymisé : décompte seulement). */
  unused: string[];
  /** Incohérences détectées : élément équipé retiré ou inconnu, condition vers un trophée ou une mesure absente, icône inconnue. */
  inconsistencies: { id: string; problem: string }[];
}

/**
 * Vue d'administration. Règles de confidentialité (phase 13.5.1) :
 *  - sans `canFinance` (droit `contributions.view`), les titres financiers et tout ce qui s'en déduit (condition, effectifs, « jamais équipé »,
 *    incohérences) n'existent pas dans la réponse ;
 *  - sans `canManage` (droit `settings.manage`), les récompenses SECRÈTES sont omises en entier (nom, condition, effectif, identifiant) ;
 *    seul leur nombre est indiqué. Elles ne sont gérables que par qui peut les retirer.
 */
export async function getAdminOverview(
  prisma: PrismaClient,
  knownIcons: ReadonlySet<string>,
  access: { canFinance: boolean; canManage: boolean } = { canFinance: false, canManage: false },
): Promise<AdminOverview> {
  const [rows, off, members] = await Promise.all([
    prisma.identityProfile.findMany({ select: { bannerKey: true, frameKey: true, accentKey: true, bio: true, prefs: true } }),
    disabledSet(prisma),
    prisma.progressionProfile.count(),
  ]);
  const used = new Map<string, number>();
  const bump = (id: string) => used.set(id, (used.get(id) ?? 0) + 1);
  const density: Record<string, number> = {};
  const motion = { on: 0, off: 0, system: 0 };
  const inconsistencies: AdminOverview['inconsistencies'] = [];
  for (const r of rows) {
    for (const [kind, key] of [
      ['frame', r.frameKey],
      ['banner', r.bannerKey],
      ['accent', r.accentKey],
    ] as const) {
      if (!key) continue;
      const cid = `${kind}:${key}`;
      bump(cid);
      if (!OWN_BY_ID.has(cid)) inconsistencies.push({ id: cid, problem: 'Élément équipé absent du catalogue.' });
    }
    const p = parsePrefs(r.prefs);
    density[p.density] = (density[p.density] ?? 0) + 1;
    if (p.reduceMotion === true) motion.on++;
    else if (p.reduceMotion === false) motion.off++;
    else motion.system++;
  }
  const titles = await prisma.progressionProfile.groupBy({
    by: ['equippedTitle'],
    where: { equippedTitle: { not: null } },
    _count: { _all: true },
  });
  for (const t of titles) if (t.equippedTitle) used.set(`title:${t.equippedTitle}`, t._count._all);
  const catalogue: AdminCosmetic[] = [];
  let hiddenSecrets = 0;
  for (const e of entries(access.canFinance)) {
    const d = e.def;
    if (d.secret && !access.canManage) {
      if (d.kind !== 'trophy' && d.kind !== 'emblem' && d.kind !== 'medal') hiddenSecrets++;
      continue;
    }
    if (d.kind === 'trophy' || d.kind === 'emblem' || d.kind === 'medal') continue; // dérivés de PROGRESSION : pas de réglage propre
    const c = d.condition;
    if (c.kind === 'trophy' && !TROPHY_BY_KEY.get(c.key))
      inconsistencies.push({ id: d.id, problem: `Trophée « ${c.key} » absent du catalogue de PROGRESSION.` });
    if (c.kind === 'trophy' && TROPHY_BY_KEY.get(c.key) && !TROPHY_BY_KEY.get(c.key)!.tiers[c.tier - 1])
      inconsistencies.push({ id: d.id, problem: `Palier ${c.tier} inexistant pour « ${c.key} ».` });
    if (d.icon && !knownIcons.has(d.icon)) inconsistencies.push({ id: d.id, problem: `Icône « ${d.icon} » absente du manifeste.` });
    catalogue.push({
      id: d.id,
      kind: d.kind,
      label: d.label,
      rarity: d.rarity,
      condition: conditionText(c),
      secret: !!d.secret,
      disabled: off.has(d.id),
      equippedBy: used.get(d.id) ?? 0,
      icon: d.icon ?? null,
      tint: d.tint,
    });
  }
  for (const id of off)
    if (!OWN_BY_ID.has(id) && !id.startsWith('title:'))
      inconsistencies.push({ id, problem: 'Réglage de retrait pour un élément inconnu.' });
  const byKind: Record<string, Record<string, number>> = {};
  for (const c of catalogue) if (c.equippedBy > 0) (byKind[c.kind] ??= {})[c.id] = c.equippedBy;
  const defaults = new Set([DEFAULT_FRAME, DEFAULT_BANNER, DEFAULT_ACCENT, 'title:nouvelle-recrue']);
  return {
    catalogue,
    hiddenSecrets,
    stats: {
      members,
      withIdentity: rows.length,
      withBio: rows.filter((r) => r.bio.length > 0).length,
      byKind,
      density,
      reduceMotion: motion,
    },
    unused: catalogue
      .filter((c) => c.equippedBy === 0 && !defaults.has(c.id) && ['frame', 'banner', 'accent', 'title'].includes(c.kind))
      .map((c) => c.id),
    inconsistencies,
  };
}

/** Retire ou rétablit un cosmétique (modification sensible : l'appelant exige `settings.manage` en direct ; journal d'audit sans donnée de membre). */
export async function setCosmeticDisabled(
  prisma: PrismaClient,
  actor: { discordId: string },
  id: string,
  disabled: boolean,
): Promise<void> {
  const known = OWN_BY_ID.has(id) || (id.startsWith('title:') && TITLE_BY_KEY.has(id.slice(6)));
  if (!known) throw new IdentityError('cosmetic', 'Cosmétique inconnu.', 404);
  if (id === DEFAULT_FRAME || id === DEFAULT_BANNER || id === DEFAULT_ACCENT || id === 'title:nouvelle-recrue')
    throw new IdentityError('cosmetic', 'Les éléments par défaut ne peuvent pas être retirés.', 409);
  await prisma.$transaction(async (tx) => {
    await tx.identityCosmeticOverride.upsert({ where: { key: id }, create: { key: id, disabled }, update: { disabled } });
    if (disabled) {
      // Un élément retiré ne reste équipé chez personne : remise à la valeur par défaut, version incrémentée (un atelier ouvert reçoit un 409).
      const short = shortKey(id);
      const bump = { version: { increment: 1 } };
      if (id.startsWith('frame:')) await tx.identityProfile.updateMany({ where: { frameKey: short }, data: { frameKey: null, ...bump } });
      else if (id.startsWith('banner:'))
        await tx.identityProfile.updateMany({ where: { bannerKey: short }, data: { bannerKey: null, ...bump } });
      else if (id.startsWith('accent:'))
        await tx.identityProfile.updateMany({ where: { accentKey: short }, data: { accentKey: null, ...bump } });
      else if (id.startsWith('title:'))
        await tx.progressionProfile.updateMany({ where: { equippedTitle: short }, data: { equippedTitle: null } });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: disabled ? 'identity.cosmetic_disabled' : 'identity.cosmetic_enabled',
      actorDiscordId: actor.discordId,
      targetType: 'cosmetic',
      targetId: id,
    });
  });
}

export const ACCENT_IDS = ACCENTS.map((a) => a.id);
export const FRAME_IDS = FRAMES.map((a) => a.id);
export const BANNER_IDS = BANNERS.map((a) => a.id);
export type { MetricKey };
