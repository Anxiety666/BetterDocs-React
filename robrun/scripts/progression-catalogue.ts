import { writeFileSync } from 'node:fs';
import {
  CHALLENGE_PERIODS,
  CLAN_MILESTONES,
  GOAL_SUGGESTIONS,
  METRICS,
  PERIOD_LABEL,
  RARITIES,
  RARITY_LABEL,
  RARITY_XP,
  SYSTEM_CHALLENGES,
  TITLES,
  TROPHIES,
  TROPHY_CATEGORIES,
  XP_RULES,
  describeTier,
  levelBand,
  levelProgress,
  trophyFinancial,
  xpForLevel,
} from '../packages/core/src';

/**
 * Génère `docs/CATALOGUE-PROGRESSION-13-3.md` à partir du code (une seule source de vérité) : règles d'expérience, courbe, succès,
 * titres, défis, objectifs. Aucune base de données, aucun réseau. Usage : `npm run progression:catalogue`.
 */
const out: string[] = [];
const p = (s = ''): void => void out.push(s);

p('# Catalogue de la progression — phase 13.3');
p();
p('Document généré par `npm run progression:catalogue` à partir du code : il ne peut pas diverger du comportement réel.');
p();
p('## Courbe de niveaux (1 à 100)');
p();
p('| Niveau | Points cumulés | Palier |');
p('| --- | ---: | --- |');
for (const l of [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100]) p(`| ${l} | ${xpForLevel(l)} | ${levelBand(l).name} |`);
p();
p(`Le niveau 100 demande ${xpForLevel(100)} points. Niveau 1 → 2 : ${levelProgress(0).needed} points.`);
p();
p('## Règles d’expérience');
p();
p('| Règle | Source | Points | Plafond / semaine | Rendement décroissant | Annulée si la source l’est | Financière |');
p('| --- | --- | ---: | ---: | ---: | --- | --- |');
for (const r of XP_RULES)
  p(
    `| ${r.label} | ${r.source} | ${r.points} | ${r.weeklyCap ?? '—'} | ${r.diminishAfter === null ? '—' : `après ${r.diminishAfter}`} | ${r.reversible ? 'oui' : 'non'} | ${r.financial ? 'oui (jamais visible des autres)' : 'non'} |`,
  );
p();
p(`Bonus de trophée selon la rareté : ${RARITIES.map((r) => `${RARITY_LABEL[r]} ${RARITY_XP[r]}`).join(', ')}.`);
p();
p('## Succès');
p();
p(
  `${TROPHIES.length} succès, ${TROPHIES.reduce((n, t) => n + t.tiers.length, 0)} paliers, ${TROPHIES.filter((t) => t.secret).length} secrets.`,
);
for (const cat of TROPHY_CATEGORIES) {
  const list = TROPHIES.filter((t) => t.category === cat);
  if (!list.length) continue;
  p();
  p(`### ${cat}`);
  p();
  p('| Succès | Mesure | Paliers (rareté) | Particularité |');
  p('| --- | --- | --- | --- |');
  for (const t of list) {
    const tiers = t.tiers.map((x, i) => `${describeTier(t, i + 1)} (${RARITY_LABEL[x.rarity]})`).join(' ; ');
    const flags = [t.secret ? 'secret' : '', trophyFinancial(t) ? 'financier' : ''].filter(Boolean).join(', ');
    p(
      `| ${t.secret ? '*(secret : nom masqué avant déblocage)* ' : ''}${t.name} | ${METRICS[t.metric].label} | ${t.secret ? '—' : tiers} | ${flags || '—'} |`,
    );
  }
}
p();
p('## Titres honorifiques');
p();
p('Un titre est cosmétique : jamais de permission, de grade ni de rôle Discord.');
p();
p('| Titre | Condition |');
p('| --- | --- |');
for (const t of TITLES) p(`| ${t.secret ? '*(secret)* ' : ''}${t.label} | ${t.secret ? '—' : t.hint} |`);
p();
p('## Défis fournis');
p();
for (const period of CHALLENGE_PERIODS) {
  const list = SYSTEM_CHALLENGES.filter((c) => c.period === period);
  if (!list.length) continue;
  p(`### ${PERIOD_LABEL[period]}`);
  p();
  for (const c of list) p(`- **${c.title}** — ${c.description} Objectif ${c.target}, récompense ${c.rewardXp} points.`);
  p();
}
p('## Objectifs collectifs suggérés');
p();
for (const g of GOAL_SUGGESTIONS) p(`- **${g.title}** — ${g.description}`);
p();
p('## Accomplissements collectifs permanents');
p();
for (const m of CLAN_MILESTONES) p(`- ${m.name} (${RARITY_LABEL[m.rarity]}) : ${m.at}`);
p();

const target = process.argv[2] ?? 'docs/CATALOGUE-PROGRESSION-13-3.md';
writeFileSync(target, `${out.join('\n')}\n`);
console.log(`Catalogue écrit : ${target} (${TROPHIES.length} succès, ${TITLES.length} titres, ${SYSTEM_CHALLENGES.length} défis).`);
