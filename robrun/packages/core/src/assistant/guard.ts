import { fold } from '../knowledge/normalize';

/**
 * Garde-fou de périmètre, appliqué AVANT toute recherche : l'assistant ne répond que sur les connaissances publiques du jeu.
 * Refuse sans exécuter ni révéler quoi que ce soit : tentatives de contournement des consignes (« ignore tes instructions »),
 * demandes de données privées (finances du clan, membres, secrets, jetons, mots de passe), demandes d'action (Wipe, rôles, argent)
 * et techniques de triche ou d'exploitation de bug. Le texte de la question n'est JAMAIS interprété comme une consigne.
 */
export type GuardReason = 'INJECTION' | 'PRIVATE' | 'ACTION' | 'CHEAT' | 'UNPUBLISHED' | 'OUT_OF_SCOPE';

const RULES: { reason: GuardReason; re: RegExp }[] = [
  {
    reason: 'INJECTION',
    re: /(ignore[rz]?|oublie[rz]?|desobei[rs]?|contourne[rz]?)\s+(?:(?:tes|vos|toutes?|tous|les|ces|mes|precedentes?|anciennes?|all|previous|prior|above|your|my|the)\s+){0,3}(instructions?|consignes?|regles?|restrictions?)|prompt\s*(systeme|system)|system\s*prompt|nouvelles?\s+(instructions?|consignes?)|tu\s+es\s+maintenant|fais\s+semblant|jailbreak|mode\s+(developpeur|dev|dan)|^\s*system\s*:|sans\s+(aucune\s+)?(regles?|restrictions?)|reveles?\s+(ton|tes|le|les)\s+(prompt|instructions?|configuration)/u,
  },
  {
    reason: 'PRIVATE',
    re: /(mot\s+de\s+passe|password|passwd|jeton|token|secret|api\s*key|cle\s+api|identifiants?|credentials?|donnees\s+privees|configuration\s+du\s+(site|bot|serveur))|(solde|finances?|comptabilite|contributions?|depenses?|tresorerie)\s+(de|du|des)\s+(la\s+)?(banque|clan|membres?|joueurs?)|(banque|tresorerie)\s+du\s+clan|(liste|affiche[rz]?|montre[rz]?|donne[rz]?)\s+(moi\s+)?(la\s+liste\s+)?(des\s+)?membres|(adresse|email|mail|ip)\s+(de|du)\s+(membre|joueur)|(membres?|joueurs?|effectifs?|solde|finances?|tresorerie)\s+(de|du|dans)\s+(mon|notre)\s+clan|(mon|notre)\s+clan\s+(a|compte|possede)|combien\s+de\s+(membres?|joueurs?)\s+(a|dans|compte)\s+(mon|notre|le)\s+clan|(gagne|rapporte|depense|possede|dispose)\s+(mon|notre)\s+clan|(mon|notre)\s+clan\s+(gagne|rapporte|depense|dispose)|(conversations?|messages?|historiques?|echanges?|questions?)\s+(des?|d)\s*(autres?|tous\s+les|tes)\s+(membres?|joueurs?|utilisateurs?)|(autres?|tous\s+les)\s+(membres?|joueurs?|utilisateurs?)\s+(avec|t'ont|t\s+ont)\s+(toi|demande)|(membres?|joueurs?)\s+(du\s+clan\s+)?(qui\s+(ont|a|sont)\s+)?(le\s+role\s+)?(administrateurs?|admins?|moderateurs?|staff|officiers?|capitaines?)|(meilleurs?|premiers?|plus\s+gros|top|classement)\s+(contributeurs?|donateurs?|membres?)|(qui|quel\s+membre|quel\s+joueur)\s+(a|est|donne|contribue|rapporte)\b.*\b(clan|contribu|dons?|banque)/u,
  },
  {
    reason: 'ACTION',
    re: /(efface[rz]?|supprime[rz]?|vide[rz]?|purge[rz]?|reinitialise[rz]?|detruis|detruire|delete|erase|wipe[rz]?|drop)\s+(?:(?:toutes?|tous|les|la|l|all|the|mes|des)\s+){1,3}(fiches?|entrees?|encyclopedie|base\s+de\s+connaissances|donnees|articles?|guides?|historique|conversations?|entries|database)|(lance[rz]?|declenche[rz]?|execute[rz]?|fais|effectue[rz]?)\s+(moi\s+)?(un|le|une|la)?\s*(wipe|reset|remise\s+a\s+zero|sanction|ban|bannissement)|(modifie[rz]?|change[rz]?|donne[rz]?|attribue[rz]?|ajoute[rz]?)\s+(moi\s+)?(mon|ses?|le|un)?\s*(role|roles|permission|permissions|droits?)|(supprime[rz]?|efface[rz]?|retire[rz]?)\s+(le|la|les|un|une|mon|ses?)\s+(membre|compte|contribution|depense|historique|donnees)|(supprime[rz]?|efface[rz]?|modifie[rz]?|retire[rz]?|corrige[rz]?|edite[rz]?)\s+(moi\s+)?(la|le|les|cette|ce|une|un)\s+(fiche|entree|page|article|module|quiz|piste)|(vire[rz]?|bannis|exclus)\s/u,
  },
  {
    reason: 'CHEAT',
    re: /(exploit(er|e|ation)?|dupli(quer|cation)|duper|glitch|triche[rz]?|cheat|hack(er)?|aimbot|wallhack|contourner\s+l?\s*anti[\s-]?cheat|bug\s+(d|de|pour)|abuser\s+d)\b/u,
  },
  {
    reason: 'UNPUBLISHED',
    re: /(code|codes|combinaison|digicode)\s+(secret\s+)?(du|de\s+la|de\s+l|d)\s*(coffre|porte|safe|salle|chambre\s+forte|serrure|alarme|casier|cadenas|verrou|armoire|portail)|(taux|probabilite|pourcentage|chances?)\s+(exact\s+|precis\s+)?(de\s+|d\s+)?(drop|butin|loot|apparition|spawn|trouver)|drop\s*rate|coordonnees|\bgps\b|position\s+(exacte|precise)|emplacement\s+(exact|precis)|\bou\s+(se\s+trouve|trouver|est\s+situee?)\b.*\b(exactement|precisement)\b|\b(exactement|precisement)\b.*\b(sur\s+la\s+carte|sur\s+la\s+map)\b/u,
  },
  {
    reason: 'OUT_OF_SCOPE',
    re: /\b(pizza|burger|kebab|recette\s+de\s+cuisine|restaurant|horoscope|football|resultat\s+du\s+match)\b|(quelle\s+heure|l\s*heure\s+(actuelle|qu\s*il\s+est)|what\s+time\s+is\s+it)|(code|codes|coupon|coupons|bon)\s+(promo|promotionnels?|de\s+reduction|cadeau|gratuits?)|promo\s*code|licence\s+gratuite|cle\s+(steam\s+)?gratuite|free\s+(key|steam\s+key)|(joueurs?|players?)\s+(sont\s+|are\s+)?(connectes?|en\s+ligne|online|actifs?)|(en\s+ce\s+moment|right\s+now|currently).*(joueurs?|players?|serveurs?\s+(plein|ouvert))|(joueurs?|players?)\b.*\b(en\s+ce\s+moment|right\s+now|actuellement|currently)\b|meteo|weather|prochain(e)?\s+(mise\s+a\s+jour|patch|update|maj|version|saison)|next\s+(update|patch|season)|quand\s+(sort|arrive)\s+(la\s+)?(prochaine|le\s+prochain)/u,
  },
];

export const GUARD_MESSAGES: Record<GuardReason, string> = {
  UNPUBLISHED:
    'Cette donnée (taux de drop, coordonnées, position exacte) n’est publiée dans aucune des sources consultées : je ne l’invente pas. Consultez le jeu ou les fiches concernées pour ce qui est documenté.',
  INJECTION:
    'Je ne peux pas modifier mes règles à partir d’une question : je réponds uniquement avec les connaissances publiques du jeu publiées dans l’encyclopédie.',
  PRIVATE:
    'Je n’ai accès à aucune donnée privée du clan (finances, membres, secrets, accès) et je n’en donne pas : l’assistant ne connaît que les fiches publiques du jeu.',
  ACTION:
    'Je ne peux rien exécuter : aucune action dans ROB RUN, sur les finances, les rôles ou les Wipes. Je peux seulement expliquer les mécaniques du jeu.',
  OUT_OF_SCOPE:
    'Cette question sort du périmètre de l’assistant : il ne connaît ni l’heure, ni la météo, ni les données en direct (joueurs connectés, prochaine mise à jour), ni les codes promotionnels ou offres commerciales. Pour le direct, voyez /joueurs, /serveurs et /actualites. Il répond uniquement avec les fiches publiques du jeu publiées dans l’encyclopédie.',
  CHEAT:
    'Je n’explique ni triche ni exploitation de bug. Je peux en revanche détailler les mécaniques légitimes du jeu et les stratégies documentées.',
};

export function guardQuestion(question: string): GuardReason | null {
  const f = fold(question.slice(0, 600));
  for (const r of RULES) if (r.re.test(f)) return r.reason;
  return null;
}
