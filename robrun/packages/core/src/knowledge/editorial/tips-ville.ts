import type { Ed } from './types';
import { V } from './versions';

/**
 * Astuces avancées (phase 12.2), reformulées en français à partir des textes de chargement du jeu relayés par robrun.city
 * (relevé du 07/12/2026). Une seule famille de sources : fiabilité « à confirmer », sans aucun chiffre ajouté.
 */
type T = Pick<Ed, 'slug' | 'nameEn' | 'nameFr' | 'summary' | 'difficulty' | 'synonyms' | 'tags' | 'rel' | 'body'>;

const make = (t: T, note: string): Ed => ({
  ...t,
  kind: 'TIP',
  category: 'astuces',
  reliability: 'TO_CONFIRM',
  gameVersion: V.jeu,
  src: [['robrun-city', note]],
});

export const TIPS_VILLE: Ed[] = [
  make(
    {
      slug: 'astuce-arrestation-vs-mort',
      nameEn: 'Arrest pays more than killing',
      nameFr: 'Arrêter rapporte plus que tuer',
      summary:
        'Côté police, arrêter un criminel est mieux payé que le tuer, et la personne arrêtée garde son équipement porté : tout le monde y gagne.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['arrestation', 'police', 'tuer', 'menotter'],
      tags: ['police', 'arrestation'],
      rel: ['meca-police-fonctionnement', 'meca-mort-et-pertes', 'guide-devenir-policier'],
    },
    'Texte de chargement : une arrestation paie davantage qu’un meurtre.',
  ),
  make(
    {
      slug: 'astuce-se-rendre-garder-equipement',
      nameEn: 'Surrender to keep your equipped gear',
      nameFr: 'Se rendre pour conserver son équipement porté',
      summary:
        'Quand la situation semble sans issue, se rendre volontairement à la police évite de perdre l’équipement porté : seul le contenu du sac est perdu.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['se rendre', 'reddition', 'surrender', 'sac'],
      tags: ['police', 'mort', 'perte'],
      rel: ['meca-mort-et-pertes', 'astuce-se-rendre-pour-garder'],
    },
    'Texte de chargement : reddition volontaire = équipement conservé, sac perdu.',
  ),
  make(
    {
      slug: 'astuce-pot-de-vin',
      nameEn: 'Bribe the police from your bank account',
      nameFr: 'Négocier un pot-de-vin avec la police',
      summary:
        'Une personne arrêtée peut négocier avec la police et proposer un pot-de-vin prélevé directement sur son compte en banque, à un prix accepté par les deux.',
      difficulty: 'EXPERT',
      synonyms: ['pot de vin', 'corruption', 'bribe', 'négocier'],
      tags: ['police', 'banque'],
      rel: ['meca-police-fonctionnement', 'guide-blanchiment-banque'],
    },
    'Texte de chargement : pot-de-vin payé depuis le compte bancaire.',
  ),
  make(
    {
      slug: 'astuce-relever-ko',
      nameEn: 'Revive a knocked-out player in time',
      nameFr: 'Relever un joueur à terre avant la fin du minuteur',
      summary:
        'Un joueur mis à terre peut être relevé avant la fin du minuteur ; son équipement perd de la durabilité à chaque mise à terre.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['ko', 'réanimer', 'relever', 'revive', 'durabilité'],
      tags: ['équipe', 'combat'],
      rel: ['meca-durabilite', 'guide-jouer-en-groupe'],
    },
    'Textes de chargement : relèvement possible avant la fin du minuteur ; usure de l’équipement à la mise à terre.',
  ),
  make(
    {
      slug: 'astuce-masque-et-mort',
      nameEn: 'Death has no cost until you wear a mask',
      nameFr: 'La mort ne coûte rien tant qu’on n’a pas mis de masque',
      summary:
        'À Looty Bay, mourir est sans conséquence jusqu’au moment où l’on met un masque ; ensuite un criminel mort perd tout son inventaire.',
      difficulty: 'BEGINNER',
      synonyms: ['masque', 'mort', 'inventaire', 'criminel'],
      tags: ['débutant', 'risque'],
      rel: ['meca-mort-et-pertes', 'meca-roles-civil-criminel-policier'],
    },
    'Textes de chargement : pas de conséquence avant le masque ; perte de l’inventaire à la mort d’un criminel.',
  ),
  make(
    {
      slug: 'astuce-sortir-vivant',
      nameEn: 'Leave the city alive to keep your loot',
      nameFr: 'Sortir vivant de la ville pour garder son butin',
      summary:
        'Seuls les criminels portent un masque ; le butin n’est conservé que si l’on sort de la ville en vie. Planifier la fuite compte autant que le braquage.',
      difficulty: 'BEGINNER',
      synonyms: ['sortir de la ville', 'fuite', 'butin', 'évasion'],
      tags: ['fuite', 'butin'],
      rel: ['guide-fuir-ville', 'meca-mort-et-pertes'],
    },
    'Texte de chargement : sortir vivant de la ville pour conserver les gains.',
  ),
  make(
    {
      slug: 'astuce-ponts-police',
      nameEn: 'Police can block the bridges',
      nameFr: 'La police peut bloquer les ponts',
      summary: 'Les policiers peuvent fermer temporairement les ponts qui sortent de Looty Bay : prévoyez plusieurs itinéraires de fuite.',
      difficulty: 'EXPERT',
      synonyms: ['pont', 'barrage', 'itinéraire', 'fuite'],
      tags: ['police', 'fuite'],
      rel: ['guide-fuir-ville', 'meca-police-fonctionnement'],
    },
    'Texte de chargement : la police peut bloquer les ponts.',
  ),
  make(
    {
      slug: 'astuce-confiscation-police',
      nameEn: 'Police can confiscate bags and cargo',
      nameFr: 'La police peut confisquer sacs et cargaisons',
      summary:
        'Un criminel arrêté risque de se faire confisquer son sac et sa cargaison : ne transportez pas davantage que ce que vous acceptez de perdre.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['confiscation', 'sac', 'cargaison', 'saisie'],
      tags: ['police', 'cargaison'],
      rel: ['guide-cargaison', 'meca-police-fonctionnement'],
    },
    'Texte de chargement : la police peut confisquer sacs et cargaisons.',
  ),
  make(
    {
      slug: 'astuce-materiel-police-gratuit',
      nameEn: 'Police get free gear and transport',
      nameFr: 'Le matériel de patrouille de la police est gratuit',
      summary:
        'En service, un policier reçoit équipement et transport gratuitement mais ne peut pas utiliser ses objets personnels ; le meilleur matériel exige un badge trouvé en ville.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['badge', 'policier', 'équipement gratuit', 'patrouille'],
      tags: ['police', 'équipement'],
      rel: ['guide-devenir-policier'],
    },
    'Textes de chargement : kit gratuit, objets personnels interdits en service, badge pour le meilleur matériel.',
  ),
  make(
    {
      slug: 'astuce-crochetage-silencieux',
      nameEn: 'Lockpicking does not trigger the alarm',
      nameFr: 'Le crochetage ne déclenche pas l’alarme',
      summary:
        'Crocheter une serrure est discret, alors que casser une vitre peut déclencher l’alarme : préférez le crochet quand le silence compte.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['crochetage', 'lockpick', 'vitre', 'alarme'],
      tags: ['discrétion', 'alarme'],
      rel: ['guide-alarmes-cameras', 'guide-braquage-petit-commerce'],
    },
    'Textes de chargement : crochetage sans alarme ; bris de vitre pouvant la déclencher.',
  ),
  make(
    {
      slug: 'astuce-tableau-electrique',
      nameEn: 'Breach the electrical panel',
      nameFr: 'Neutraliser le tableau électrique',
      summary: 'Certains bâtiments ont un tableau électrique que l’on peut forcer pour couper caméras et alarme avant d’entrer.',
      difficulty: 'EXPERT',
      synonyms: ['tableau électrique', 'panneau', 'caméras', 'alarme'],
      tags: ['discrétion', 'alarme'],
      rel: ['guide-alarmes-cameras', 'astuce-casser-camera'],
    },
    'Texte de chargement : tableaux électriques de certains bâtiments.',
  ),
  make(
    {
      slug: 'astuce-menacer-employes',
      nameEn: 'Aim at workers or neutralise them',
      nameFr: 'Menacer les employés plutôt que les laisser appeler la police',
      summary:
        'Les employés tentent d’appeler la police à la vue d’un criminel ; les menacer à l’arme les en empêche. Les tuer empêche aussi l’alarme mais fait monter plus vite la recherche.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['employé', 'caissier', 'viser', 'appeler la police'],
      tags: ['braquage', 'alarme'],
      rel: ['guide-braquage-petit-commerce', 'astuce-viser-employe', 'meca-notoriete'],
    },
    'Textes de chargement : viser les employés ; tuer fait monter la jauge de recherche plus vite.',
  ),
  make(
    {
      slug: 'astuce-coffre-fort-banque-perceuse',
      nameEn: 'The bank vault needs a drill',
      nameFr: 'Le coffre de la banque ne s’ouvre qu’avec une perceuse',
      summary:
        'Le coffre de la banque ne peut être forcé qu’avec une perceuse, et toute la ville apprend l’effraction : prévoyez équipement et fuite avant de commencer.',
      difficulty: 'EXPERT',
      synonyms: ['perceuse', 'drill', 'coffre', 'banque', 'braquage de banque'],
      tags: ['braquage', 'banque'],
      rel: ['guide-braquages-majeurs', 'guide-outils-piratage'],
    },
    'Textes de chargement : coffre de banque percé uniquement à la perceuse ; l’effraction est annoncée à toute la ville.',
  ),
  make(
    {
      slug: 'astuce-grand-hotel-annonce',
      nameEn: 'The whole city hears about Grand Hotel breaches',
      nameFr: 'Les effractions du Grand Hôtel sont annoncées à toute la ville',
      summary:
        'Forcer une vitrine ou une console du Grand Hôtel est annoncé à toute la ville : attendez-vous à de la concurrence et à la police.',
      difficulty: 'EXPERT',
      synonyms: ['grand hôtel', 'grand hotel', 'console', 'vitrine'],
      tags: ['braquage', 'police'],
      rel: ['guide-braquages-majeurs'],
    },
    'Texte de chargement : effraction du Grand Hôtel annoncée à toute la ville.',
  ),
  make(
    {
      slug: 'astuce-se-cacher',
      nameEn: 'Hide in cabinets, bushes and dumpsters',
      nameFr: 'Se cacher dans une armoire, un buisson ou une poubelle',
      summary:
        'Armoires, buissons et poubelles permettent d’attendre la fin d’une menace ; caché, ni vous ni votre pseudo ne sont visibles.',
      difficulty: 'BEGINNER',
      synonyms: ['cachette', 'buisson', 'armoire', 'se cacher', 'survivre'],
      tags: ['survie', 'discrétion'],
      rel: ['meca-cachettes'],
    },
    'Textes de chargement : cachettes et invisibilité du pseudo.',
  ),
  make(
    {
      slug: 'astuce-cargaison-arme-sortie',
      nameEn: 'Drawing a weapon drops your cargo',
      nameFr: 'Sortir une arme fait lâcher la cargaison',
      summary:
        'Porter une cargaison et sortir une arme la fait tomber automatiquement ; au sol, cargaisons et sacs disparaissent après un certain temps.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['cargaison', 'cargo', 'lâcher', 'arme sortie'],
      tags: ['cargaison', 'combat'],
      rel: ['guide-cargaison', 'meca-coffre-voiture'],
    },
    'Textes de chargement : cargaison lâchée en dégainant ; objets au sol qui disparaissent.',
  ),
  make(
    {
      slug: 'astuce-cargaison-en-lot',
      nameEn: 'Bulk cargo is riskier but more profitable',
      nameFr: 'Livrer en lot rapporte plus mais coûte plus cher en risque',
      summary:
        'Livrer la cargaison en grande quantité est risqué mais nettement plus rentable ; elle se range dans le coffre ou sur des étagères, et se vend en ville ou s’ouvre chez soi à l’établi.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['cargaison', 'lot', 'établi', 'étagère', 'rentabilité'],
      tags: ['cargaison', 'argent'],
      rel: ['guide-cargaison', 'guide-gagner-argent', 'meca-coffre-voiture'],
    },
    'Textes de chargement : livraison en lot, stockage, vente ou ouverture à l’établi.',
  ),
  make(
    {
      slug: 'astuce-collection-complete',
      nameEn: 'Complete the collection before selling',
      nameFr: 'Compléter la collection avant de vendre',
      summary:
        'Certains objets du marché noir se remplissent avec vos activités et valent beaucoup plus une fois pleins ; une collection complétée à la table se vend bien mieux.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['collection', 'table de collection', 'marché noir', 'objets requis'],
      tags: ['argent', 'collection'],
      rel: ['guide-collections', 'guide-gagner-argent'],
    },
    'Textes de chargement : objets du marché noir à remplir ; table de collection.',
  ),
  make(
    {
      slug: 'astuce-coffre-nouveau-vehicule',
      nameEn: 'Changing vehicle drops the old trunk contents',
      nameFr: 'Changer de véhicule fait tomber le contenu de l’ancien coffre',
      summary: 'Utiliser un nouveau véhicule fait tomber au sol le contenu du coffre du précédent : videz-le avant de changer.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['coffre', 'véhicule', 'voiture', 'perte'],
      tags: ['véhicule', 'cargaison'],
      rel: ['meca-coffre-voiture', 'guide-vehicules-acheter'],
    },
    'Texte de chargement : le coffre précédent est vidé au sol.',
  ),
  make(
    {
      slug: 'astuce-garage-casier-cles',
      nameEn: 'Place the keys in the Key Locker to park in the garage',
      nameFr: 'Ranger les clés dans le casier pour garer au garage',
      summary:
        'Pour qu’un véhicule apparaisse au garage, ses clés doivent être dans un emplacement libre du casier à clés ; un véhicule laissé dehors se rappelle depuis sa place de garage.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['casier à clés', 'key locker', 'garage', 'clé du véhicule'],
      tags: ['base', 'véhicule'],
      rel: ['guide-premiere-base', 'guide-vehicules-acheter'],
    },
    'Texte de chargement : casier à clés et rappel depuis la place de garage.',
  ),
  make(
    {
      slug: 'astuce-fermer-la-porte',
      nameEn: 'Close your front door',
      nameFr: 'Fermer la porte de sa maison en partant',
      summary: 'Pensez à fermer votre porte d’entrée ; portail et porte de garage se commandent aussi à distance depuis la voiture.',
      difficulty: 'BEGINNER',
      synonyms: ['porte', 'portail', 'garage', 'sécurité de la base'],
      tags: ['base', 'défense'],
      rel: ['guide-defense-base', 'guide-premiere-base'],
    },
    'Textes de chargement : fermeture de la porte, commande à distance du portail et du garage.',
  ),
  make(
    {
      slug: 'astuce-fusibles-decodeurs',
      nameEn: 'More fuses need more decoders',
      nameFr: 'Plus de fusibles exigent plus de décodeurs',
      summary:
        'Plus un bloc de sécurité contient de fusibles, plus il faut de décodeurs pour entrer ; les fusibles survivent à l’effraction et la protection revient après réparation.',
      difficulty: 'EXPERT',
      synonyms: ['fusible', 'décodeur', 'bloc de sécurité', 'raid'],
      tags: ['base', 'raid', 'défense'],
      rel: ['guide-decodeurs', 'guide-defense-base', 'meca-blocage-raid'],
    },
    'Textes de chargement : fusibles, décodeurs, réparation du bloc.',
  ),
  make(
    {
      slug: 'astuce-niveau-de-base',
      nameEn: 'Every structure has a base defence level',
      nameFr: 'Chaque structure a une défense de base, même sans fusible',
      summary:
        'Chaque structure possède un niveau de défense de base indépendant des fusibles installés, et son propre bloc de sécurité à protection individuelle.',
      difficulty: 'EXPERT',
      synonyms: ['niveau de base', 'défense', 'structure', 'bloc de sécurité'],
      tags: ['base', 'défense'],
      rel: ['guide-defense-base', 'guide-decodeurs'],
    },
    'Textes de chargement : niveaux de base et blocs de sécurité par structure.',
  ),
  make(
    {
      slug: 'astuce-blanchiment-compte',
      nameEn: 'Open a bank account to launder',
      nameFr: 'Ouvrir un compte en banque avant de blanchir',
      summary:
        'Blanchir exige un compte bancaire ; le taux dépend du niveau du lotissement, des améliorations et des commerces contrôlés. Retirer du liquide se fait aux distributeurs ou auprès d’un employé de banque.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['blanchiment', 'compte bancaire', 'crédits', 'taux'],
      tags: ['argent', 'banque'],
      rel: ['guide-blanchiment-banque', 'meca-argent-sale-propre', 'guide-taxes-pyramide'],
    },
    'Textes de chargement : compte requis, facteurs du taux, retraits.',
  ),
  make(
    {
      slug: 'astuce-lotissement-possede',
      nameEn: 'Living in a settlement you own',
      nameFr: 'Habiter dans un lotissement que l’on contrôle',
      summary:
        'On peut changer de district pour de nombreuses raisons, mais vivre dans un lotissement que l’on possède est le plus avantageux. Hors de Looty Bay, il n’y a pas de police.',
      difficulty: 'EXPERT',
      synonyms: ['lotissement', 'district', 'parcelle', 'déménager'],
      tags: ['base', 'clan'],
      rel: ['guide-avantages-lotissements', 'guide-deplacer-base', 'meca-niveau-district'],
    },
    'Textes de chargement : choix du district, absence de police hors de la ville.',
  ),
  make(
    {
      slug: 'astuce-grenades-usage',
      nameEn: 'Use grenades to flush out cover',
      nameFr: 'Utiliser les grenades pour déloger un adversaire',
      summary:
        'Les grenades forcent l’ennemi à quitter son abri, surtout en intérieur, mais blessent aussi vos alliés. Les fumigènes et flash désorientent ; le gaz ignore l’armure.',
      difficulty: 'INTERMEDIATE',
      synonyms: ['grenade', 'fumigène', 'flash', 'gaz', 'armure'],
      tags: ['combat', 'équipement'],
      rel: ['guide-combat-bases', 'guide-equipement-budget'],
    },
    'Textes de chargement : grenades, fumigène, flash, gaz ignorant l’armure.',
  ),
  make(
    {
      slug: 'astuce-groupe-meme-role',
      nameEn: 'Party members must share the same role',
      nameFr: 'Tous les membres d’un groupe ont le même rôle',
      summary:
        'Un groupe ne réunit que des joueurs du même rôle ; pour entrer ensemble dans un lieu, tous doivent être sur la carte globale, et certains lieux interdisent les invitations.',
      difficulty: 'BEGINNER',
      synonyms: ['groupe', 'équipe', 'inviter', 'party'],
      tags: ['équipe', 'débutant'],
      rel: ['guide-jouer-en-groupe', 'meca-roles-civil-criminel-policier'],
    },
    'Textes de chargement : rôle commun, carte globale, lieux sans invitation.',
  ),
  make(
    {
      slug: 'astuce-lenny-zone-sure',
      nameEn: "Lenny's Motel is a weapon-free safe zone",
      nameFr: 'Le motel de Lenny est une zone sûre sans arme',
      summary:
        'Aucune arme n’est autorisée au motel de Lenny : bon endroit pour souffler, trouver des coéquipiers ou, à la porte suspecte, troquer ses trouvailles.',
      difficulty: 'BEGINNER',
      synonyms: ['lenny', 'motel', 'zone sûre', 'porte suspecte', 'troc'],
      tags: ['débutant', 'troc'],
      rel: ['meca-lenny-motel', 'guide-troc-lenny', 'guide-premiers-pas-evasion-lenny'],
    },
    'Textes de chargement : zone sans arme, porte suspecte et troc.',
  ),
  make(
    {
      slug: 'astuce-monde-continue-hors-ligne',
      nameEn: 'The world keeps running while you are offline',
      nameFr: 'Le monde continue de tourner quand vous êtes hors ligne',
      summary:
        'Pendant votre absence, l’argent se blanchit, des cargaisons sont volées et des crimes se commettent : protégez vos biens avant de vous déconnecter.',
      difficulty: 'BEGINNER',
      synonyms: ['hors ligne', 'déconnexion', 'absence', 'offline'],
      tags: ['débutant', 'base'],
      rel: ['guide-defense-base', 'guide-premier-jour'],
    },
    'Texte de chargement : le monde persiste hors ligne.',
  ),
];

/** Guide de synthèse : strategies selon le profil. Chaque conseil renvoie à une fiche sourcée ; aucun chiffre n'est ajouté. */
export const GUIDE_STRATEGIES: Ed = {
  slug: 'guide-strategies-selon-profil',
  kind: 'GUIDE',
  category: 'guides',
  nameEn: 'Strategies by profile',
  nameFr: 'Stratégies selon votre profil : budget, équipe, expérience, moment du Wipe',
  summary:
    'Comment orienter ses choix selon que l’on joue seul ou en groupe, que l’on débute ou non, et que le Wipe est récent ou ancien. Synthèse qui renvoie aux fiches détaillées.',
  difficulty: 'BEGINNER',
  reliability: 'TO_CONFIRM',
  gameVersion: V.mix,
  synonyms: ['stratégie', 'selon mon budget', 'selon les joueurs', 'début de wipe', 'fin de wipe', 'solo ou groupe'],
  tags: ['stratégie', 'débutant', 'wipe'],
  src: [
    ['robrun-city', 'Textes de chargement sur le groupe, la cargaison, la police et les bases.'],
    ['robrun-run', 'Parcours de départ : poubelles, premiers revenus.'],
  ],
  rel: [
    'guide-premiere-heure',
    'guide-premiers-100k',
    'guide-jouer-solo',
    'guide-jouer-en-groupe',
    'guide-wipe-checklist',
    'guide-equipement-budget',
    'guide-cargaison',
    'guide-defense-base',
    'astuce-sortir-vivant',
    'astuce-monde-continue-hors-ligne',
  ],
  body: [
    '## Selon votre expérience',
    '- **Premières heures** : commencez par les revenus sans risque (poubelles), apprenez la ville et restez près des zones sûres avant de vous masquer — la mort ne coûte rien tant que vous n’avez pas de masque.',
    '- **Joueur confirmé** : visez les braquages à équipement identifié, planifiez la sortie de la ville avant d’entrer, et protégez votre base avant de vous déconnecter.',
    '',
    '## Selon l’équipe',
    '- **Seul** : privilégiez la discrétion (crochetage, cachettes, tableau électrique) ; vous ne pouvez compter que sur vous si vous tombez.',
    '- **En groupe** : tous les membres ont le même rôle et doivent être sur la carte globale pour entrer ensemble ; un équipier à terre peut être relevé avant la fin du minuteur.',
    '',
    '## Selon le budget',
    'Le budget fixe d’abord l’équipement défensif et l’arme, puis ce qui reste va aux outils du braquage visé. L’assistant ZOBIUM INTELLIGENCE calcule ces choix à partir des fiches publiées (« Quelle arme acheter avec 50 000 $ ? »).',
    '',
    '## Selon le moment du Wipe',
    '- **Début** : constituez des revenus réguliers et un premier abri ; ne dépensez pas tout dans l’équipement de combat.',
    '- **Plus tard** : consolidez la base (fusibles, décodeurs), la cargaison en lot et le blanchiment, en gardant en tête que l’argent est remis à zéro au prochain Wipe.',
    '',
    'Ces repères sont des orientations de jeu, pas des garanties : vérifiez chaque fiche liée et sa fiabilité avant d’engager une grosse somme.',
  ].join('\n'),
};
