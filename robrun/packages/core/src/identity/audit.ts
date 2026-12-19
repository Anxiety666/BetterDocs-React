import { MAX_LEVEL } from '../progression/curve';
import { metricCeiling } from '../progression/ceilings';
import { RARITY_RANK, TITLES, TROPHY_BY_KEY, type Rarity } from '../progression/catalog';
import { OWN_COSMETICS, type CosmeticDef, type UnlockCondition } from './catalog';

/**
 * Audit statique du catalogue cosmétique (phase 13.5.1) : pures données, aucune base. Chaque anomalie porte une gravité :
 *  - `erreur` : récompense impossible, doublon, secret sans trophée réel : bloque les tests ;
 *  - `avis`   : écart de cohérence à connaître (rareté qui ne suit pas la difficulté…) : listé dans le rapport.
 */
export interface Finding {
  severity: 'erreur' | 'avis';
  id: string;
  message: string;
}

/** Difficulté comparable d'une condition au sein d'une même famille (niveau, ou mesure donnée) ; `null` quand elle n'est pas comparable. */
function difficulty(cond: UnlockCondition): { family: string; n: number } | null {
  switch (cond.kind) {
    case 'always':
      return { family: 'always', n: 0 };
    case 'level':
      return { family: 'level', n: cond.level };
    case 'metric':
      return { family: `metric:${cond.metric}`, n: cond.at };
    case 'trophy':
    case 'rarity':
      return null;
  }
}

/** `null` si la condition peut être remplie avec le contenu actuel, sinon la raison de l'impossibilité. */
export function reachability(cond: UnlockCondition): string | null {
  switch (cond.kind) {
    case 'always':
      return null;
    case 'level':
      return cond.level >= 1 && cond.level <= MAX_LEVEL ? null : `niveau ${cond.level} hors de la courbe (1..${MAX_LEVEL})`;
    case 'metric': {
      const ceil = metricCeiling(cond.metric);
      return ceil !== null && cond.at > ceil ? `seuil ${cond.at} au-dessus du contenu disponible (${ceil}) pour « ${cond.metric} »` : null;
    }
    case 'trophy': {
      const trophy = TROPHY_BY_KEY.get(cond.key);
      if (!trophy) return `trophée « ${cond.key} » inexistant`;
      const tier = trophy.tiers[cond.tier - 1];
      if (!tier) return `palier ${cond.tier} inexistant pour « ${cond.key} »`;
      const ceil = metricCeiling(trophy.metric);
      return ceil !== null && tier.at > ceil ? `palier ${cond.tier} de « ${cond.key} » au-dessus du contenu disponible (${ceil})` : null;
    }
    case 'rarity':
      return null;
  }
}

export function auditCosmetics(defs: readonly CosmeticDef[] = OWN_COSMETICS): Finding[] {
  const out: Finding[] = [];
  const ids = new Set<string>();
  for (const d of defs) {
    if (ids.has(d.id)) out.push({ severity: 'erreur', id: d.id, message: 'identifiant en double' });
    ids.add(d.id);
    const why = reachability(d.condition);
    if (why) out.push({ severity: 'erreur', id: d.id, message: `récompense impossible : ${why}` });
    if (d.secret) {
      const src = d.condition.kind === 'trophy' ? TROPHY_BY_KEY.get(d.condition.key) : undefined;
      if (!src?.secret) out.push({ severity: 'erreur', id: d.id, message: 'récompense secrète qui ne dépend pas d’un trophée secret' });
      if (!d.icon) out.push({ severity: 'avis', id: d.id, message: 'secret sans icône à dévoiler' });
    }
    if (!d.description.trim()) out.push({ severity: 'erreur', id: d.id, message: 'description vide (condition incompréhensible)' });
    if (d.kind === 'frame' && !d.frameStyle) out.push({ severity: 'erreur', id: d.id, message: 'cadre sans forme' });
    if (d.kind === 'banner' && !d.scene) out.push({ severity: 'erreur', id: d.id, message: 'bannière sans illustration' });
  }
  const byKind = new Map<string, CosmeticDef[]>();
  for (const d of defs) byKind.set(d.kind, [...(byKind.get(d.kind) ?? []), d]);
  for (const [kind, list] of byKind) {
    // Redondance : même catégorie, exactement la même condition (hors « toujours »).
    const seen = new Map<string, string>();
    for (const d of list) {
      if (d.condition.kind === 'always') continue;
      const sig = JSON.stringify(d.condition);
      const prior = seen.get(sig);
      if (prior) out.push({ severity: 'erreur', id: d.id, message: `même condition que « ${prior} » (${kind}) : redondant` });
      seen.set(sig, d.id);
    }
    // Cohérence de rareté : au sein d'une famille de difficulté, plus c'est dur, jamais plus commun.
    const comparable = list.flatMap((d) => {
      const df = difficulty(d.condition);
      return df ? [{ d, ...df }] : [];
    });
    for (const a of comparable)
      for (const b of comparable)
        if (a.family === b.family && a.n < b.n && RARITY_RANK[a.d.rarity] > RARITY_RANK[b.d.rarity])
          out.push({
            severity: 'avis',
            id: b.d.id,
            message: `plus difficile que « ${a.d.id} » (${a.n} → ${b.n}) mais de rareté inférieure (${b.d.rarity} < ${a.d.rarity})`,
          });
  }
  return out;
}

/** Titres : mêmes vérifications d'atteignabilité (ils viennent de PROGRESSION mais s'équipent dans l'atelier). */
export function auditTitles(): Finding[] {
  const out: Finding[] = [];
  for (const t of TITLES) {
    const cond = t.condition as UnlockCondition;
    const why = reachability(cond);
    if (why) out.push({ severity: 'erreur', id: `title:${t.key}`, message: `titre impossible : ${why}` });
  }
  return out;
}

export const RARITY_ORDER: Rarity[] = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'];
