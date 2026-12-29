/**
 * SMART AUTOPILOT — analyse et plan d'installation (fonctions PURES : aucune écriture, aucun appel réseau).
 * L'état réel du serveur et de la base est fourni par `service.ts` ; le plan est recalculé à chaque demande (jamais fait confiance au client).
 */
import { createHash } from 'node:crypto';
import { missingBotPermissions } from '../announcements/discord-permissions';
import type { ChannelContext } from '../announcements/discord-sync';
import { AUTOMATIONS, getAutomation, type AutomationDef } from '../automation/constants';
import { automationTargetVerdictFor } from '../automation/audience';
import { type AutomationConfigView, type Params } from '../automation/config';
import { normalizeParams } from '../automation/config';
import { previewOf } from '../automation/message';
import { buildPreset, presetAdvice, recommendedStyle } from '../automation/presets';
import { DEFAULT_SMART } from '../automation/smart';
import { upcomingRuns } from '../automation/smart-ops';
import type { DiscordManagedChannel, DiscordRoleData } from '../discord/types';
import {
  AUTOMATION_PLAN,
  CATEGORIES,
  modeIncludes,
  NEEDS_DECISION,
  SLOTS,
  type AutopilotMode,
  type CategoryId,
  type SlotDef,
} from './blueprint';

/**
 * Personnalisation du plan par l'administrateur. TOUT est revalidé ici : un choix invalide est ignoré (et signalé), jamais appliqué.
 * Aucune personnalisation ne peut élargir un accès : une automatisation publique peut rejoindre un salon réservé, jamais l'inverse ;
 * la confidentialité du salon retenu est revérifiée par le même contrôle que pour un salon proposé par le plan.
 */
export interface PlanCustomization {
  /** Automatisations écartées (même si le mode les inclut). */
  exclude: string[];
  /** Automatisations ajoutées alors que le mode ne les inclut pas. */
  include: string[];
  /** Emplacement → nom du salon à créer. */
  rename: Record<string, string>;
  /** Emplacement → salon EXISTANT à utiliser (jamais modifié). */
  bind: Record<string, string>;
  /** Automatisation → emplacement d'accueil (regroupement de plusieurs automatisations dans un même salon). */
  group: Record<string, string>;
  /** Automatisation → réglages de fréquence (validés par le catalogue). */
  params: Record<string, Params>;
}
export const NO_CUSTOM: PlanCustomization = { exclude: [], include: [], rename: {}, bind: {}, group: {}, params: {} };

/** Peut-on placer cette automatisation dans cet emplacement sans élargir son public ? */
export function groupAllowed(automationKey: string, slotId: string): boolean {
  const slot = SLOTS.find((s) => s.id === slotId);
  const def = getAutomation(automationKey);
  if (!slot || !def || NEEDS_DECISION[automationKey]) return false;
  return slot.access === 'perms' || def.audience.public === true;
}

/** Automatisations de chaque emplacement après regroupement (les regroupements invalides sont ignorés). */
export function effectiveSlotAutomations(custom: PlanCustomization): Map<string, string[]> {
  const out = new Map<string, string[]>(SLOTS.map((s) => [s.id, [...s.automations]]));
  for (const [key, target] of Object.entries(custom.group)) {
    if (!groupAllowed(key, target)) continue;
    for (const [id, list] of out)
      if (list.includes(key))
        out.set(
          id,
          list.filter((k) => k !== key),
        );
    out.get(target)!.push(key);
  }
  return out;
}

export interface VolumeEstimate {
  perChannel: {
    slot: string;
    name: string;
    automations: string[];
    /** Messages programmés par jour (quotidien, hebdomadaire, mensuel : valeur moyenne). */
    scheduledPerDay: number;
    /** Au plus par jour pour les vérifications à intervalle (seulement s'il y a quelque chose à signaler). */
    alertsMaxPerDay: number;
    risk: 'ok' | 'attention' | 'risque';
  }[];
  totalScheduledPerDay: number;
  totalAlertsMaxPerDay: number;
  warnings: string[];
}

export interface AutopilotPlanInput {
  mode: AutopilotMode;
  guildId: string;
  now: Date;
  /** Salons, catégories et surcharges (SERVER MANAGER). */
  channels: DiscordManagedChannel[];
  roles: DiscordRoleData[];
  /** Contexte de confidentialité (même fonction que celle qui protège CHAQUE envoi). */
  chan: ChannelContext;
  configs: Map<string, AutomationConfigView>;
  /** Emplacement → salon, mémorisé par une installation précédente. */
  bound: Record<string, string>;
  /** Emplacement → rôles Discord existants qui détiennent tous les droits des automatisations du salon. */
  holders: Record<string, string[]>;
  /** Emplacements que l'administrateur a cochés alors qu'ils ne portent aucune automatisation (facultatifs). */
  optionalSlots: string[];
  /** Personnalisation (facultative). */
  custom?: PlanCustomization;
  /** Nom du site pour les aperçus. */
  siteName?: string;
}

export type SlotAction = 'reuse' | 'create' | 'blocked' | 'optional' | 'unused';
export interface CategoryStep {
  id: CategoryId;
  name: string;
  reuseId: string | null;
}
export interface SlotStep {
  slot: string;
  category: CategoryId;
  access: SlotDef['access'];
  action: SlotAction;
  name: string;
  channelId: string | null;
  /** Pour une création : rôles autorisés à voir le salon (accès réservé). */
  viewerRoleIds: string[];
  automations: string[];
  reasons: string[];
  /** Salon existant écarté (et pourquoi) : jamais modifié. */
  rejected: { id: string; name: string; why: string }[];
}
export type AutomationState = 'ready' | 'already' | 'blocked' | 'decision' | 'excluded';
export interface AutomationStep {
  key: string;
  label: string;
  state: AutomationState;
  slot: string | null;
  reasons: string[];
  why: string;
  antiSpam: string;
  /** Confidentialité : qui peut lire le salon cible. */
  confidentiality: string;
  frequency: string;
  schedule: string;
  thresholds: string;
  mention: string;
  /** Réglages qui seront enregistrés (jamais d'activation sans accord). */
  params: Params;
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
  title: string | null;
  body: string | null;
  color: number | null;
  delivery: 'full';
  next: { at: string; outcome: string }[];
  /** Aperçu du message (valeurs fictives). */
  preview: { title: string; description: string; fields: { name: string; value: string }[] } | null;
  /** Messages programmés par jour (moyenne) ou, pour un intervalle, maximum par jour. */
  perDay: number;
  perDayKind: 'scheduled' | 'max';
}
export interface AutopilotContradiction {
  code: 'shared_channel_mixed' | 'same_channel_two_slots' | 'enabled_without_channel';
  message: string;
  automations: string[];
}
export interface Analysis {
  guildChannelCount: number;
  categories: { id: string; name: string }[];
  associations: { key: string; channelId: string; channelName: string | null; enabled: boolean }[];
  missing: string[];
  contradictions: AutopilotContradiction[];
  /** Salons où le bot peut publier (pour choisir un salon existant dans l'assistant). */
  channels: { id: string; name: string }[];
}
export interface InstallPlan {
  mode: AutopilotMode;
  categories: CategoryStep[];
  slots: SlotStep[];
  automations: AutomationStep[];
  analysis: Analysis;
  volume: VolumeEstimate;
  /** Choix de personnalisation ignorés (et pourquoi). */
  ignored: string[];
  /** Empreinte du plan : l'application refuse un plan dont l'état du serveur a changé depuis l'aperçu. */
  hash: string;
  totals: {
    createChannels: number;
    createCategories: number;
    reused: number;
    ready: number;
    already: number;
    blocked: number;
    decision: number;
  };
}

export const normalize = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const CATEGORY_KEYWORD: Record<CategoryId, string> = {
  info: 'informations',
  operations: 'operations',
  progression: 'progression',
  communaute: 'communaute',
  gestion: 'gestion',
  technique: 'technique',
};

const isPostable = (c: DiscordManagedChannel): boolean => c.type === 0 || c.type === 5;

function findCategory(channels: DiscordManagedChannel[], id: CategoryId): DiscordManagedChannel | null {
  const kw = CATEGORY_KEYWORD[id];
  return channels.filter((c) => c.type === 4 && normalize(c.name).includes(kw)).sort((a, b) => a.position - b.position)[0] ?? null;
}

const configuredAutomations = (def: AutomationDef, configs: Map<string, AutomationConfigView>): AutomationConfigView | undefined =>
  configs.get(def.key);

function mostCommon(values: string[]): string | null {
  const count = new Map<string, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Salon candidat d'un emplacement, par ordre de confiance : liaison mémorisée, salon déjà utilisé par ses automatisations, nom explicite. */
function candidateFor(slot: SlotDef, input: AutopilotPlanInput): { channel: DiscordManagedChannel; via: string } | null {
  const postable = input.channels.filter(isPostable);
  const byId = (id: string | undefined) => postable.find((c) => c.id === id) ?? null;
  const bound = byId(input.bound[slot.id]);
  if (bound) return { channel: bound, via: 'liaison mémorisée par une installation précédente' };
  const used = mostCommon(
    slot.automations.map((k) => input.configs.get(k)?.channelId).filter((v): v is string => typeof v === 'string' && v.length > 0),
  );
  const usedChannel = byId(used ?? undefined);
  if (usedChannel) return { channel: usedChannel, via: 'salon déjà utilisé par ces automatisations' };
  const byName = postable
    .filter((c) => {
      const n = normalize(c.name);
      return slot.hints.some((h) => n.includes(normalize(h)));
    })
    .sort((a, b) => a.position - b.position)[0];
  if (byName) return { channel: byName, via: 'nom du salon existant' };
  return null;
}

function privacyOf(
  slot: SlotDef,
  channel: DiscordManagedChannel,
  autos: AutomationDef[],
  input: AutopilotPlanInput,
): { ok: true } | { ok: false; why: string; hard: boolean } {
  for (const def of autos) {
    const v = automationTargetVerdictFor(input.chan, def, { channelId: channel.id, roleIds: [] }, input.holders[slot.id] ?? []);
    if (v.ok) continue;
    if (v.code === 'missing_permissions') {
      const text = input.chan.channels.find((c) => c.id === channel.id);
      const missing = text ? missingBotPermissions(input.chan.perm, text, { id: input.chan.botId, roleIds: input.chan.botRoleIds }) : [];
      return {
        ok: false,
        hard: true,
        why: `le bot ne peut pas y publier${missing.length ? ` (droits manquants : ${missing.map((m) => String(m)).join(', ')})` : ''}`,
      };
    }
    if (v.code === 'audience_not_allowed')
      return {
        ok: false,
        hard: false,
        why: `salon visible par des rôles sans droit sur ces informations${v.leaks.length ? ` (${v.leaks.slice(0, 3).join(', ')})` : ''}`,
      };
    if (v.code === 'channel_not_found') return { ok: false, hard: true, why: 'salon introuvable pour le bot' };
    return { ok: false, hard: false, why: `refusé (${v.code})` };
  }
  return { ok: true };
}

/** Publications par jour : moyenne pour une programmation fixe, MAXIMUM pour une vérification à intervalle (borné par l'anti-spam). */
export function perDayOf(schedule: AutomationDef['schedule'], params: Params): number {
  if (schedule === 'daily') return 1;
  if (schedule === 'weekly') return 1 / 7;
  if (schedule === 'monthly') return 1 / 30;
  const every = Number(params.everyMinutes);
  return Number.isFinite(every) && every >= 1 ? Math.min(240, 1440 / every) : 24;
}

/** Volume de publications prévu par salon, avec détection des risques de spam (calcul pur, rien n'est envoyé). */
export function estimateVolume(slots: SlotStep[], automations: AutomationStep[]): VolumeEstimate {
  const live = automations.filter((a) => (a.state === 'ready' || a.state === 'already') && a.slot);
  const perChannel: VolumeEstimate['perChannel'] = [];
  const warnings: string[] = [];
  for (const s of slots) {
    const mine = live.filter((a) => a.slot === s.slot);
    if (mine.length === 0) continue;
    const scheduled = mine.filter((a) => a.perDayKind === 'scheduled').reduce((t, a) => t + a.perDay, 0);
    const alerts = mine.filter((a) => a.perDayKind === 'max').reduce((t, a) => t + a.perDay, 0);
    const risk = scheduled > 6 || scheduled + alerts > 48 ? 'risque' : scheduled > 3 || alerts >= 24 ? 'attention' : 'ok';
    if (risk !== 'ok')
      warnings.push(
        `Le salon « ${s.name} » peut recevoir jusqu’à ${Math.round(scheduled + alerts)} message(s) par jour : ${
          risk === 'risque' ? 'risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en' : 'à surveiller'
        }.`,
      );
    perChannel.push({
      slot: s.slot,
      name: s.name,
      automations: mine.map((a) => a.key),
      scheduledPerDay: Math.round(scheduled * 100) / 100,
      alertsMaxPerDay: Math.round(alerts * 10) / 10,
      risk,
    });
  }
  const totalScheduledPerDay = Math.round(perChannel.reduce((t, c) => t + c.scheduledPerDay, 0) * 100) / 100;
  const totalAlertsMaxPerDay = Math.round(perChannel.reduce((t, c) => t + c.alertsMaxPerDay, 0) * 10) / 10;
  if (totalScheduledPerDay > 6)
    warnings.push(
      `Au total ${totalScheduledPerDay} messages programmés par jour en moyenne : le mode « Complet » n’impose pas de tout publier, écartez ce qui ne sert pas.`,
    );
  return { perChannel, totalScheduledPerDay, totalAlertsMaxPerDay, warnings };
}

export function buildPlan(input: AutopilotPlanInput): InstallPlan {
  const custom = input.custom ?? NO_CUSTOM;
  const ignored: string[] = [];
  const eff = effectiveSlotAutomations(custom);
  const labelOf = (k: string) => getAutomation(k)?.label ?? k;
  for (const [k, target] of Object.entries(custom.group))
    if (!groupAllowed(k, target))
      ignored.push(
        `Regroupement de « ${labelOf(k)} » ignoré : cet emplacement n’existe pas ou élargirait l’accès à des données réservées.`,
      );
  const isIncluded = (k: string): boolean =>
    !custom.exclude.includes(k) && (modeIncludes(input.mode, AUTOMATION_PLAN[k]?.minMode ?? 'COMPLETE') || custom.include.includes(k));
  const defsOf = (slot: SlotDef): AutomationDef[] =>
    (eff.get(slot.id) ?? [])
      .map((k) => getAutomation(k))
      .filter((d): d is AutomationDef => d !== undefined)
      .filter((d) => isIncluded(d.key));

  const slots: SlotStep[] = [];
  const slotOfAuto = new Map<string, SlotStep>();
  const categories = new Map<CategoryId, CategoryStep>();
  const needCategory = (id: CategoryId) => {
    if (!categories.has(id)) categories.set(id, { id, name: CATEGORIES[id].name, reuseId: findCategory(input.channels, id)?.id ?? null });
  };
  const takenNames = new Set(input.channels.filter(isPostable).map((c) => c.name));

  for (const slot of SLOTS) {
    const autos = defsOf(slot);
    const chosenOptional = slot.automations.length === 0 && input.optionalSlots.includes(slot.id);
    const step: SlotStep = {
      slot: slot.id,
      category: slot.category,
      access: slot.access,
      action: 'unused',
      name: slot.name,
      channelId: null,
      viewerRoleIds: [],
      automations: autos.map((d) => d.key),
      reasons: [],
      rejected: [],
    };
    if (autos.length === 0 && !chosenOptional) {
      step.action = slot.automations.length === 0 ? 'optional' : 'unused';
      step.reasons.push(
        slot.automations.length === 0
          ? 'Aucune automatisation ne publie ici : salon facultatif, seulement si vous cochez sa création (un module du site peut l’utiliser).'
          : 'Aucune automatisation de cet emplacement n’est incluse dans ce mode.',
      );
      const cand = candidateFor(slot, input);
      if (cand) step.reasons.push(`Un salon « ${cand.channel.name} » existe déjà : il pourra servir (aucune création).`);
      slots.push(step);
      continue;
    }
    let cand = candidateFor(slot, input);
    const chosenId = custom.bind[slot.id];
    let explicit = false;
    if (chosenId) {
      const chosen = input.channels.filter(isPostable).find((c) => c.id === chosenId);
      if (chosen) {
        cand = { channel: chosen, via: 'salon choisi par vous' };
        explicit = true;
      } else ignored.push(`Salon choisi pour « ${slot.name} » introuvable ou non publiable : ignoré.`);
    }
    let reuse: DiscordManagedChannel | null = null;
    if (cand) {
      if (cand.channel.type === 5 && slot.access !== 'public') {
        step.rejected.push({
          id: cand.channel.id,
          name: cand.channel.name,
          why: 'salon d’annonces (diffusable) : refusé pour des données non publiques',
        });
      } else if (autos.length === 0) {
        reuse = cand.channel;
        step.reasons.push(`Réutilise « ${cand.channel.name} » (${cand.via}).`);
      } else {
        const p = privacyOf(slot, cand.channel, autos, input);
        if (p.ok) {
          reuse = cand.channel;
          step.reasons.push(`Réutilise « ${cand.channel.name} » (${cand.via}) : confidentialité et droits du bot vérifiés.`);
        } else if (p.hard) {
          step.action = 'blocked';
          step.channelId = cand.channel.id;
          step.reasons.push(
            `Le salon « ${cand.channel.name} » convient mais ${p.why}. Les droits d’un salon existant ne sont jamais modifiés automatiquement : accordez au bot « Voir le salon », « Envoyer des messages » et « Intégrer des liens » sur ce salon, puis relancez l’analyse.`,
          );
          slots.push(step);
          for (const d of autos) slotOfAuto.set(d.key, step);
          continue;
        } else if (explicit) {
          step.action = 'blocked';
          step.channelId = cand.channel.id;
          step.reasons.push(
            `Le salon « ${cand.channel.name} » que vous avez choisi ne convient pas : ${p.why}. Rien n’est modifié ; choisissez un autre salon ou laissez le plan en créer un.`,
          );
          slots.push(step);
          for (const d of autos) slotOfAuto.set(d.key, step);
          continue;
        } else {
          step.rejected.push({ id: cand.channel.id, name: cand.channel.name, why: p.why });
        }
      }
    }
    if (reuse) {
      step.action = 'reuse';
      step.channelId = reuse.id;
      step.name = reuse.name;
    } else {
      const holders = input.holders[slot.id] ?? [];
      if (slot.access === 'perms' && holders.length === 0) {
        step.action = 'blocked';
        step.reasons.push(
          'Aucun rôle Discord existant ne détient les droits du site nécessaires à ce salon réservé : accordez-les d’abord dans Administration → Permissions (jamais attribué automatiquement).',
        );
        slots.push(step);
        for (const d of autos) slotOfAuto.set(d.key, step);
        continue;
      }
      step.action = 'create';
      step.viewerRoleIds = slot.access === 'perms' ? holders : [];
      let name = slot.name;
      if (step.rejected.length > 0) name = `${slot.name}-privé`;
      const wanted = custom.rename[slot.id] ? normalize(custom.rename[slot.id]!).slice(0, 90) : '';
      if (custom.rename[slot.id] && !wanted) ignored.push(`Nom proposé pour « ${slot.name} » invalide : nom d’origine conservé.`);
      if (wanted) name = wanted;
      if (takenNames.has(name)) {
        // Un salon de ce nom existe déjà mais n'a pas pu être retenu : ne pas créer un homonyme.
        step.action = 'blocked';
        step.reasons.push(
          `Un salon « ${name} » existe déjà mais ne convient pas : renommez-le ou choisissez un autre salon dans la page Automatisation.`,
        );
        slots.push(step);
        for (const d of autos) slotOfAuto.set(d.key, step);
        continue;
      }
      takenNames.add(name);
      step.name = name;
      step.reasons.push(
        slot.access === 'perms'
          ? `Création d’un salon réservé aux ${step.viewerRoleIds.length} rôle(s) qui détiennent les droits nécessaires.`
          : 'Création d’un salon en lecture seule pour les membres (le bot publie).',
      );
      needCategory(slot.category);
    }
    slots.push(step);
    for (const d of autos) slotOfAuto.set(d.key, step);
  }

  // Une catégorie n'est créée que si un salon doit y être créé ; réutilisée si elle existe.
  const automations: AutomationStep[] = AUTOMATIONS.map((def) => {
    const entry = AUTOMATION_PLAN[def.key];
    const preset = buildPreset(def.key, recommendedStyle(def));
    const adv = presetAdvice(def.key);
    const step = slotOfAuto.get(def.key) ?? null;
    const existing = configuredAutomations(def, input.configs);
    const included = isIncluded(def.key);
    const perDayKind: AutomationStep['perDayKind'] = def.schedule === 'interval' ? 'max' : 'scheduled';
    const merged = { ...(preset?.params ?? {}), ...(custom.params[def.key] ?? {}) };
    const checkedParams = normalizeParams(def, merged);
    if (!checkedParams.ok) ignored.push(`Réglage « ${checkedParams.field} » de « ${def.label} » invalide : valeur recommandée conservée.`);
    const effParams = checkedParams.ok ? checkedParams.params : (preset?.params ?? {});
    const base = {
      key: def.key,
      label: def.label,
      slot: step?.slot ?? null,
      why: entry?.why ?? '',
      antiSpam: entry?.antiSpam ?? '',
      confidentiality:
        def.audience.public === true
          ? 'Données publiques : publiable dans un salon ouvert ou d’annonces.'
          : 'Données du clan : salon réservé aux rôles autorisés (revérifié à chaque envoi).',
      frequency: adv?.frequency ?? '',
      schedule: adv?.schedule ?? '',
      thresholds: adv?.thresholds ?? '',
      mention: adv?.mention ?? '',
      params: effParams,
      days: preset?.days ?? [],
      windowStart: preset?.windowStart ?? null,
      windowEnd: preset?.windowEnd ?? null,
      title: preset?.title ?? null,
      body: preset?.body ?? null,
      color: preset?.color ?? null,
      delivery: 'full' as const,
      next: [] as { at: string; outcome: string }[],
      preview: previewOf(def.key, input.siteName ?? 'Site'),
      perDay: perDayOf(def.schedule, effParams),
      perDayKind,
    };
    const reasons: string[] = [];
    let state: AutomationState;
    if (NEEDS_DECISION[def.key]) {
      state = 'decision';
      reasons.push(NEEDS_DECISION[def.key]!);
    } else if (!included) {
      state = 'excluded';
      reasons.push(custom.exclude.includes(def.key) ? 'Écartée par vos soins : rien n’est configuré.' : 'Hors du mode choisi.');
    } else if (!step || step.action === 'blocked') {
      state = 'blocked';
      reasons.push(...(step?.reasons ?? ['Aucun emplacement prévu.']));
    } else if (
      existing?.channelId &&
      input.channels.some((c) => c.id === existing.channelId && isPostable(c)) &&
      (existing.enabled || existing.updatedBy)
    ) {
      state = 'already';
      reasons.push('Déjà configurée : vos réglages sont conservés, rien n’est modifié.');
    } else {
      state = 'ready';
      if (step.action === 'create') reasons.push(`Sera associée au salon « ${step.name} » (à créer).`);
      else reasons.push(`Sera associée au salon « ${step.name} ».`);
      if (def.mentionRole || def.mentions) reasons.push('Aucune mention : mentions collectives désactivées, rôle à choisir par vos soins.');
      if (def.roles === 'optional') reasons.push('Rôles facultatifs : aucun rôle choisi par défaut.');
      // Simulation des prochaines exécutions (pur, rien d'enregistré).
      const cfg: AutomationConfigView = {
        key: def.key,
        enabled: true,
        enabledSince: input.now,
        channelId: 'planned',
        roleIds: [],
        params: effParams,
        title: null,
        body: null,
        color: null,
        mentionRoleIds: [],
        delivery: 'full',
        days: preset?.days ?? [],
        windowStart: preset?.windowStart ?? null,
        windowEnd: preset?.windowEnd ?? null,
        updatedBy: null,
        updatedAt: null,
      };
      const params = { ...Object.fromEntries(def.params.map((p) => [p.name, p.default])), ...cfg.params };
      cfg.params = params;
      try {
        base.next = upcomingRuns(def, cfg, { key: def.key, ...DEFAULT_SMART }, input.now, 3).map((u) => ({ at: u.at, outcome: u.outcome }));
      } catch {
        base.next = [];
      }
    }
    return { ...base, state, reasons };
  });

  const categoryList = [...categories.values()];
  const analysis = analyse(input);
  const volume = estimateVolume(slots, automations);
  const totals = {
    createChannels: slots.filter((s) => s.action === 'create').length,
    createCategories: categoryList.filter((c) => c.reuseId === null).length,
    reused: slots.filter((s) => s.action === 'reuse').length,
    ready: automations.filter((a) => a.state === 'ready').length,
    already: automations.filter((a) => a.state === 'already').length,
    blocked: automations.filter((a) => a.state === 'blocked').length,
    decision: automations.filter((a) => a.state === 'decision').length,
  };
  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        mode: input.mode,
        c: categoryList.map((c) => [c.id, c.reuseId]),
        s: slots.map((s) => [s.slot, s.action, s.name, s.channelId, s.viewerRoleIds]),
        a: automations.map((a) => [a.key, a.state, a.slot, a.params]),
      }),
    )
    .digest('hex')
    .slice(0, 32);
  return { mode: input.mode, categories: categoryList, slots, automations, analysis, volume, ignored, hash, totals };
}

/** Constats sur l'existant : associations, éléments manquants, configurations contradictoires ou redondantes. */
export function analyse(input: AutopilotPlanInput): Analysis {
  const byId = new Map(input.channels.map((c) => [c.id, c]));
  const associations = [...input.configs.values()]
    .filter((c) => c.channelId)
    .map((c) => ({ key: c.key, channelId: c.channelId!, channelName: byId.get(c.channelId!)?.name ?? null, enabled: c.enabled }));
  const missing = associations.filter((a) => a.channelName === null).map((a) => a.key);
  const contradictions: AutopilotContradiction[] = [];
  for (const c of input.configs.values()) {
    if (c.enabled && !c.channelId)
      contradictions.push({
        code: 'enabled_without_channel',
        message: 'Activée sans salon : rien ne peut être publié.',
        automations: [c.key],
      });
  }
  const perChannel = new Map<string, string[]>();
  for (const a of associations.filter((x) => x.channelName !== null))
    perChannel.set(a.channelId, [...(perChannel.get(a.channelId) ?? []), a.key]);
  for (const [, keys] of perChannel) {
    const slotIds = new Set(keys.map((k) => SLOTS.find((s) => s.automations.includes(k))?.id ?? '?'));
    const defs = keys.map((k) => getAutomation(k)).filter((d): d is AutomationDef => d !== undefined);
    const hasPublic = defs.some((d) => d.audience.public === true);
    const hasPrivate = defs.some((d) => d.audience.public !== true);
    if (hasPublic && hasPrivate)
      contradictions.push({
        code: 'shared_channel_mixed',
        message: 'Un même salon reçoit des données publiques du jeu et des données réservées du clan : vérifiez qui peut le lire.',
        automations: keys,
      });
    if (slotIds.size > 1 && keys.length > 1 && !(hasPublic && hasPrivate))
      contradictions.push({
        code: 'same_channel_two_slots',
        message: 'Plusieurs types de notifications partagent ce salon : acceptable, mais le plan en prévoit davantage.',
        automations: keys,
      });
  }
  return {
    guildChannelCount: input.channels.length,
    categories: input.channels.filter((c) => c.type === 4).map((c) => ({ id: c.id, name: c.name })),
    channels: input.channels.filter(isPostable).map((c) => ({ id: c.id, name: c.name })),
    associations,
    missing,
    contradictions,
  };
}
