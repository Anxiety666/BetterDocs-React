/**
 * `npm run progression:audit` — audit du catalogue de progression (phase 13.3.1) : chaque palier de trophée et chaque défi est confronté au contenu RÉEL
 * (modules d'Académie, quiz, parcours) et à la source de la mesure. Aucune base de données, aucun réseau. Sortie : docs/AUDIT-ACCOMPLISSEMENTS-13-3-1.md.
 */
import { writeFileSync } from 'node:fs';
import { MODULES, TRACKS, METRICS, RARITY_LABEL, RARITY_XP, SYSTEM_CHALLENGES, TROPHIES, progression, type MetricKey } from '@robrun/core';

const ADMIN_DEPENDENT: MetricKey[] = ['goals_helped', 'seasons_played', 'academy_proposals', 'departures_attended'];
const SOURCE: Record<MetricKey, string> = {
  academy_modules: 'Académie (un enregistrement par module et par membre)',
  academy_quiz_pass: 'Académie (meilleur score du module, 70 % ou plus)',
  academy_quiz_perfect: 'Académie (meilleur score du module, sans faute)',
  academy_tracks: 'Académie (tous les modules du parcours terminés)',
  academy_proposals: 'Propositions acceptées par le staff',
  events_attended: 'Présence marquée par l’organisateur (opération terminée, quorum atteint)',
  departures_attended: 'Départ collectif effectué',
  ops_best_week: 'Opérations comptées dans une même semaine ISO',
  contributions_validated: 'Jours avec une contribution validée (une par jour, jamais le montant)',
  tenure_days: 'Date d’arrivée dans le clan',
  weeks_active: 'Semaines ISO avec au moins une action justifiant de l’expérience',
  challenges_completed: 'Défis accomplis (récompense unique par période)',
  goals_helped: 'Objectifs collectifs auxquels le membre a contribué (créés par l’administration)',
  seasons_played: 'Saisons clôturées par l’administration',
  level: 'Niveau (déduit de l’expérience)',
  all_tracks_done: 'Tous les parcours terminés',
  fast_start: 'Premier module terminé dans les 24 h de la première connexion',
};

function status(metric: MetricKey, at: number, secret: boolean): string {
  const ceiling = progression.metricCeiling(metric);
  if (ceiling !== null && at > ceiling) return '⏳ nécessite du nouveau contenu';
  if (ADMIN_DEPENDENT.includes(metric))
    return secret ? '🔒 secret · dépend de l’administration' : '✅ accessible · dépend d’une action du staff';
  return secret ? '🔒 secret · accessible' : '✅ accessible';
}

const lines: string[] = [];
let tiers = 0;
let future = 0;
lines.push('# Audit des accomplissements et des défis — phase 13.3.1', '');
lines.push(
  `Contenu réel : **${MODULES.length} modules d’Académie**, **${MODULES.filter((m) => m.quiz.length > 0).length} quiz**, **${TRACKS.length} parcours**. Généré par \`npm run progression:audit\`.`,
  '',
  '## Paliers de trophées',
  '',
  '| Trophée | Palier | Seuil | Rareté | Bonus d’expérience | Plafond du contenu | État |',
  '|---|---|---|---|---|---|---|',
);
for (const def of TROPHIES) {
  def.tiers.forEach((tier, i) => {
    tiers++;
    const st = status(def.metric, tier.at, !!def.secret);
    if (st.startsWith('⏳')) future++;
    const c = progression.metricCeiling(def.metric);
    lines.push(
      `| ${def.secret ? '🔒 ' : ''}${def.name} | ${i + 1} | ${tier.at} | ${RARITY_LABEL[tier.rarity]} | +${RARITY_XP[tier.rarity]} | ${c ?? '—'} | ${st} |`,
    );
  });
}
lines.push(
  '',
  `**${tiers} paliers** : ${tiers - future} accessibles aujourd’hui, ${future} nécessitent du nouveau contenu (affichés « à venir », jamais suggérés).`,
  '',
);

lines.push('## Sources des mesures', '', '| Mesure | Source | Plafond actuel |', '|---|---|---|');
for (const k of Object.keys(METRICS) as MetricKey[])
  lines.push(`| ${METRICS[k].label} | ${SOURCE[k]} | ${progression.metricCeiling(k) ?? 'non borné'} |`);

lines.push(
  '',
  '## Défis',
  '',
  '| Défi | Période | Objectif | Récompense | Actif | Réalisable avec le contenu actuel |',
  '|---|---|---|---|---|---|',
);
for (const c of SYSTEM_CHALLENGES) {
  const ceil = progression.metricCeiling(c.metric);
  const ok = ceil === null || c.target <= ceil;
  const note = ok
    ? c.period === 'PERMANENT' || ceil === null
      ? 'oui'
      : 'oui tant qu’il reste des modules à terminer (puis « terminé : plus de contenu »)'
    : 'non';
  lines.push(
    `| ${c.title} | ${c.period} | ${c.target} × ${METRICS[c.metric].label} | +${c.rewardXp} | ${c.active ? 'oui' : 'non'} | ${note} |`,
  );
}

lines.push(
  '',
  '## Constats et décisions',
  '',
  '- **Conditions impossibles détectées** : « Studieux » palier 30 (18 modules), « Érudit » paliers 30 et 60 (18 quiz). Corrigé : « Érudit » = 3 / 10 / 15 / 30 ; les paliers 30 sont CONSERVÉS comme paliers à venir (⏳) : ils se débloqueront d’eux-mêmes quand le contenu existera, sans migration, mais ne sont jamais proposés comme atteignables.',
  '- **Redondance** : « Diplômé » palier 5 (tous les parcours) = succès secret « Bibliothécaire » (même condition). Corrigé : « Diplômé » s’arrête à 3 parcours ; le Légendaire des cinq parcours est porté par le secret.',
  '- **Trop facile** : « Semaine de feu » (3 opérations dans la semaine) alors que le plafond hebdomadaire d’expérience correspond à 4 opérations : porté à 4.',
  '- **Dépendent du staff** (aucune action possible du membre seul) : « Esprit d’équipe » (objectifs collectifs), « Saisonnier » (saisons), « Plume du clan » (propositions relues), « Départ groupé » (départs planifiés). Ils sont signalés comme tels et ne sont pas poussés dans « Bientôt à portée » sans progression réelle.',
  '- **Quiz répétables / farm** : un membre a UN enregistrement par module (meilleur score) ; l’expérience d’un quiz est attribuée une seule fois par module (clé d’attribution unique en base). Repasser un quiz ne rapporte rien. Le plafond hebdomadaire des règles d’Académie (300 / 200 / 150) borne même un rattrapage massif.',
  '- **Contributions** : comptées par jour (une par membre et par jour du clan), jamais selon le montant ; le fractionnement ne rapporte rien.',
  '- **Académie finie** : les défis hebdomadaire/mensuel d’Académie ne sont réalisables que tant qu’il reste des modules ; ils affichent « terminé : plus de contenu » au lieu de rester bloqués. À renouveler avec le contenu futur.',
  '- **Défis quotidiens** : un seul existe (« Quiz du jour »), désactivé par défaut (aucune obligation artificielle).',
  '- Aucun accomplissement ne repose sur une statistique que la plateforme n’a pas (aucune donnée du jeu).',
);
writeFileSync('docs/AUDIT-ACCOMPLISSEMENTS-13-3-1.md', lines.join('\n') + '\n');
console.log(`${tiers} paliers (${future} à venir), ${SYSTEM_CHALLENGES.length} défis`);
