import type { ModuleDef } from './types';

/**
 * Contenu livré de ZOBIUM ACADEMY. Chaque affirmation reprend une fiche déjà recoupée de l'encyclopédie (les `readingSlugs` renvoient à ces fiches) :
 * aucune valeur n'est inventée et les points « à confirmer » n'y figurent pas. Les valeurs liées à un correctif sont dites telles.
 */
const q = (question: string, choices: string[], answer: number, explain: string) => ({ q: question, choices, answer, explain });

export const MODULES: ModuleDef[] = [
  // ───────────────────────────── Recrue
  {
    slug: 'roles-et-ville',
    trackId: 'recrue',
    position: 1,
    title: 'Les rôles et la ville',
    summary: 'Civil, criminel ou policier : ce que chaque rôle permet, et combien de temps dure une visite.',
    minutes: 4,
    objectives: [
      'Distinguer civil, criminel et policier',
      'Savoir quand le statut de criminel disparaît',
      'Connaître la durée d’une visite',
    ],
    body: `À chaque entrée à Looty Bay vous choisissez un rôle.

- **Civil** : explorer sans rien perdre ; ne peut infliger aucun dégât. C'est le seul rôle qui ouvre un compte en banque.
- **Criminel** : on le devient en mettant le masque. On peut braquer et utiliser des clés, mais mourir fait perdre tout l'inventaire.
- **Policier** : équipement et véhicule fournis ; ne tue que des criminels.

Quitter la ville efface le statut de criminel. Une visite dure au maximum **40 minutes** (compte à rebours sur les 5 dernières). En groupe, tout le monde a le même rôle.`,
    tips: [
      'Tant que vous n’avez pas mis le masque, mourir en ville ne coûte rien : explorez avant de vous exposer.',
      'Choisissez votre rôle AVANT d’inviter votre groupe : il doit être commun.',
    ],
    checklist: ['Je sais ce que je risque avec le masque', 'Je connais la sortie la plus proche', 'Mon groupe a choisi le même rôle'],
    quiz: [
      q(
        'Quand perdez-vous le statut de criminel ?',
        ['En rangeant le masque', 'En quittant la ville', 'Après 5 minutes sans infraction'],
        1,
        'C’est la sortie de la ville qui efface le statut ; ranger le masque ne suffit pas.',
      ),
      q(
        'Quelle est la durée maximale d’une visite à Looty Bay ?',
        ['10 minutes', '40 minutes', 'Illimitée'],
        1,
        'La visite dure au plus 40 minutes, avec un compte à rebours sur les 5 dernières.',
      ),
    ],
    readingSlugs: ['meca-roles-civil-criminel-policier', 'meca-visite-ville-40-minutes', 'astuce-groupe-meme-role'],
  },
  {
    slug: 'mort-reddition-pertes',
    trackId: 'recrue',
    position: 2,
    title: 'Mort, reddition et pertes',
    summary: 'Ce que vous perdez selon la façon dont l’aventure se termine, et comment limiter les dégâts.',
    minutes: 4,
    objectives: ['Comparer mort et reddition', 'Savoir ce que le pot-de-vin permet', 'Ne transporter que ce qu’on accepte de perdre'],
    body: `- **Mort en criminel à Looty Bay** : tout l'inventaire est perdu.
- **Reddition à la police** : le sac est confisqué mais l'**équipement porté est conservé**.
- **Mort en civil** : rien n'est perdu.
- **Dans le désert** : mourir fait toujours perdre tout le contenu.

Une personne arrêtée peut proposer un **pot-de-vin** prélevé sur son compte en banque : s'il est accepté, elle garde tout.`,
    tips: [
      'Quand la situation semble sans issue, la reddition garde votre équipement.',
      'Ne portez pas plus que ce que vous acceptez de perdre : la police confisque sac et cargaison.',
    ],
    checklist: ['J’ai un compte en banque pour un éventuel pot-de-vin', 'Je sais où me rendre si je suis encerclé'],
    quiz: [
      q(
        'Vous vous rendez à la police. Que gardez-vous ?',
        ['Tout', 'L’équipement porté', 'Rien'],
        1,
        'Le sac est confisqué, mais l’équipement porté est conservé.',
      ),
      q(
        'Qui peut proposer un pot-de-vin ?',
        ['Un civil quelconque', 'Une personne arrêtée', 'Seulement un policier'],
        1,
        'La personne arrêtée peut négocier avec la police, depuis son compte en banque.',
      ),
    ],
    readingSlugs: ['meca-mort-et-pertes', 'astuce-se-rendre-garder-equipement', 'astuce-pot-de-vin', 'astuce-arrestation-vs-mort'],
  },
  {
    slug: 'premier-argent',
    trackId: 'recrue',
    position: 3,
    title: 'Premier argent',
    summary: 'Les revenus sans outil ni clé qui mènent au premier titre de terrain.',
    minutes: 5,
    objectives: ['Identifier les cibles faciles', 'Vendre au bon endroit', 'Viser 100 000 $ pour le premier titre de terrain'],
    body: `Onze bâtiments se braquent **sans outil ni clé** et tiennent dans les poches. Les meilleurs (bijouteries) rapportent environ 5 760 à 13 320 $ par passage : de 8 à 18 passages pour atteindre 100 000 $, le prix d'un titre de terrain de niveau 1.

Vendez au camion marqué d'un « $ » ; prenez l'argent sur le comptoir immédiatement. Les poubelles donnent un petit revenu sans risque.`,
    tips: ['Ouvrez la fiche d’un objet avant de le vendre : s’il sert à un troc ou une collection, gardez-le.'],
    checklist: ['Je connais les bâtiments sans clé', 'Je sais où est le camion « $ »', 'J’encaisse l’argent tout de suite'],
    quiz: [
      q(
        'Combien de passages faut-il environ pour 100 000 $ avec les meilleures cibles sans outil ?',
        ['1 à 2', '8 à 18', 'Plus de 100'],
        1,
        'Les bijouteries rapportent environ 5 760 à 13 320 $ par passage : 8 à 18 passages.',
      ),
    ],
    readingSlugs: [
      'guide-premiers-100k',
      'guide-vendre-receleur',
      'astuce-poubelles',
      'guide-premiere-heure',
      'guide-investissements-prioritaires',
      'guide-valeurs-butin',
    ],
  },
  {
    slug: 'argent-sale-propre',
    trackId: 'recrue',
    position: 4,
    title: 'Argent sale, argent propre',
    summary: 'Pourquoi blanchir, et comment l’argent en banque est protégé.',
    minutes: 4,
    objectives: ['Expliquer la différence liquide / crédits', 'Savoir ce qu’il faut pour blanchir'],
    body: `Le **liquide** peut être volé ou confisqué. Le **bureau de blanchiment** de votre base le convertit en **crédits bancaires**, à l'abri des voleurs jusqu'au Wipe ; les crédits se retirent en liquide aux distributeurs.

Il faut un **compte en banque** (ouvert en civil à la banque de Looty Bay). Le blanchiment continue hors ligne : protégez vos biens avant de vous déconnecter.`,
    tips: ['Blanchissez avant de vous exposer ; ne retirez que ce dont vous avez besoin.'],
    checklist: ['Mon compte est ouvert', 'J’ai blanchi avant de me déconnecter'],
    quiz: [
      q('Qu’est-ce qui peut être volé ?', ['Les crédits bancaires', 'Le liquide', 'Les deux'], 1, 'Le liquide se vole ; les crédits non.'),
    ],
    readingSlugs: ['meca-argent-sale-propre', 'guide-blanchiment-banque', 'astuce-blanchiment-compte', 'astuce-credits-contre-voleurs'],
  },
  // ───────────────────────────── Combattant
  {
    slug: 'alarmes-et-cameras',
    trackId: 'combattant',
    position: 1,
    title: 'Alarmes et caméras',
    summary: 'Les durées qui comptent et les gestes qui évitent presque tous les risques.',
    minutes: 5,
    objectives: ['Connaître les durées d’alarme et de caméra', 'Choisir crochet ou vitre', 'Gérer les employés'],
    body: `Une alarme dure **60 secondes** et sonne **10 secondes** après son déclenchement ; une caméra vous voit en environ **3,75 secondes**.

- Crocheter est discret ; casser une vitre peut déclencher l'alarme.
- Certains bâtiments ont un **tableau électrique** : le forcer coupe caméras et alarme avant l'entrée.
- Viser un employé l'empêche d'appeler la police ; le tuer remplit plus vite la jauge de recherche.`,
    tips: ['Neutralisez la caméra avant d’être filmé à l’intérieur.', 'Menacer vaut mieux que tuer : la recherche monte moins vite.'],
    checklist: ['Je repère le tableau électrique', 'J’ai un crochet', 'Je vise l’employé avant qu’il n’appelle'],
    quiz: [
      q(
        'Quelle est la méthode la plus discrète pour ouvrir une serrure ?',
        ['Casser la vitre', 'Crocheter', 'Tirer dessus'],
        1,
        'Le crochetage est silencieux ; casser une vitre peut déclencher l’alarme.',
      ),
      q(
        'Que provoque le fait de tuer un employé ?',
        ['Rien', 'La jauge de recherche monte plus vite', 'L’alarme sonne plus longtemps'],
        1,
        'Cela empêche l’appel mais remplit plus vite la jauge de recherche.',
      ),
    ],
    readingSlugs: ['guide-alarmes-cameras', 'astuce-crochetage-silencieux', 'astuce-tableau-electrique', 'astuce-menacer-employes'],
  },
  {
    slug: 'petit-commerce',
    trackId: 'combattant',
    position: 2,
    title: 'Braquer un petit commerce',
    summary: 'La méthode en trois gestes et ce qu’un commerce rapporte.',
    minutes: 4,
    objectives: ['Appliquer crochet + tableau + employé', 'Estimer le gain d’un commerce'],
    body: `Quinze commerces d'un étage ont une caisse : **crochetez-la** (silencieux), **coupez le tableau d'alarme**, **tenez le personnel en joue**. Une caisse donne 3 prises de 300 à 1 200 $ ; avec les étagères, un commerce vaut environ 1 500 à 10 800 $.

Ce sont des valeurs relevées dans les données du jeu : ce n'est jamais une garantie.`,
    tips: ['Choisissez un commerce proche d’un receleur et loin du commissariat.'],
    checklist: ['Crochet prêt', 'Tableau repéré', 'Sortie dégagée'],
    quiz: [
      q(
        'Dans quel ordre agir ?',
        ['Employé, puis caisse, puis alarme', 'Alarme (tableau), caisse (crochet), personnel en joue', 'Casser la vitre puis courir'],
        1,
        'On coupe l’alarme, on crochète la caisse et on tient le personnel en joue pour qu’il n’appelle pas.',
      ),
    ],
    readingSlugs: ['guide-braquage-petit-commerce', 'guide-alarmes-cameras'],
  },
  {
    slug: 'armes-et-combat',
    trackId: 'combattant',
    position: 3,
    title: 'Armes, armure et combat',
    summary: 'Ce qui décide d’un combat et les réflexes qui font gagner du temps.',
    minutes: 5,
    objectives: ['Lire les statistiques d’une arme', 'Choisir entre changer d’arme et recharger', 'Comprendre l’ordre armure / santé'],
    body: `Dégâts, cadence, portée à pleins dégâts, chargeur et rechargement décident d'un combat. Le **DPS affiché est théorique** (aucun tir manqué).

La santé est de 100 ; l'**armure est touchée avant la santé**. Changer d'arme (0,25 à 0,5 s) est plus rapide que recharger (2,2 à 5 s). Les soins vont de 1,8 s (injecteur, en marchant) à 10 s (trousse, immobile).`,
    tips: [
      'Changez d’arme plutôt que de recharger quand c’est possible.',
      'Les grenades font sortir l’ennemi de son abri mais blessent aussi vos alliés.',
    ],
    checklist: ['Arme secondaire équipée', 'Soin à portée'],
    quiz: [
      q(
        'Plus rapide en plein combat ?',
        ['Recharger', 'Changer d’arme', 'Les deux sont identiques'],
        1,
        'Changer d’arme prend 0,25 à 0,5 s contre 2,2 à 5 s pour recharger.',
      ),
      q('Le DPS affiché tient-il compte des tirs manqués ?', ['Oui', 'Non, il est théorique'], 1, 'Il suppose que tous les tirs touchent.'),
    ],
    readingSlugs: [
      'guide-choisir-arme',
      'guide-combat-bases',
      'astuce-grenades-usage',
      'guide-armure-et-sacs',
      'guide-armes-prix-par-braquage',
    ],
  },
  {
    slug: 'fuir-et-survivre',
    trackId: 'combattant',
    position: 4,
    title: 'Fuir et survivre',
    summary: 'Le butin n’est gardé que si l’on sort en vie : préparer la fuite compte autant que le braquage.',
    minutes: 4,
    objectives: ['Préparer plusieurs itinéraires', 'Connaître la notoriété', 'Savoir se cacher'],
    body: `Garez-vous **face à la sortie**. Les policiers peuvent **fermer les ponts** : prévoyez plusieurs itinéraires.

La notoriété monte à chaque infraction pendant une visite et se remet à zéro en sortant ; aux niveaux 1 à 5, le receleur paie +0, +10, +20, +35 et +50 %. Caché dans un buisson, une armoire ou une poubelle, ni vous ni votre pseudo ne sont visibles.`,
    tips: ['La radio de police montre les patrouilles proches.'],
    checklist: ['Véhicule face à la sortie', 'Deux itinéraires connus'],
    quiz: [
      q(
        'Que se passe-t-il pour la notoriété en quittant la ville ?',
        ['Elle reste', 'Elle repart à zéro', 'Elle double'],
        1,
        'Elle monte pendant la visite et se remet à zéro en sortant.',
      ),
    ],
    readingSlugs: ['guide-fuir-ville', 'astuce-ponts-police', 'meca-notoriete', 'astuce-se-cacher', 'guide-erreurs-courantes'],
  },
  // ───────────────────────────── Vétéran
  {
    slug: 'cargaison-et-contrebande',
    trackId: 'veteran',
    position: 1,
    title: 'Cargaison et contrebande',
    summary: 'Ramasser, vendre ou ouvrir une cargaison — et la reconditionner.',
    minutes: 5,
    objectives: ['Choisir vendre ou ouvrir', 'Éviter de perdre la caisse', 'Comprendre le reconditionnement'],
    body: `Les caisses se ramassent en ville (170 points d'apparition dans 28 bâtiments) et se vendent au camion du contrebandier (10 000 à 500 000 $ la pièce, jusqu'à +25 % de notoriété) ou s'ouvrent sur un **établi de cargaison**. Dégainer une arme fait tomber la caisse portée.

**Contrebande** : une cargaison abîmée s'achète 5 000 à 10 000 $, se reconditionne 30 minutes sur un établi (20 000 $) et se revend premium ; le gain par caisse varie de 10 000 à 25 000 $ selon les sources.`,
    tips: [
      'Livrer en grande quantité est risqué mais nettement plus rentable.',
      'Pour savoir si ouvrir rapporte plus que vendre, mesurez sur votre session : les guides se contredisent.',
    ],
    checklist: ['Je ne dégaine pas en portant une caisse', 'Mon établi est prêt'],
    quiz: [
      q(
        'Que se passe-t-il si vous sortez une arme en portant une caisse ?',
        ['Rien', 'La caisse tombe', 'La caisse est vendue'],
        1,
        'Sortir une arme la fait tomber automatiquement.',
      ),
    ],
    readingSlugs: [
      'guide-cargaison',
      'guide-contrebande',
      'astuce-cargaison-arme-sortie',
      'guide-points-a-confirmer',
      'guide-collections-liste-ensembles',
    ],
  },
  {
    slug: 'cles-outils-troc',
    trackId: 'veteran',
    position: 2,
    title: 'Clés, outils et troc',
    summary: 'Les clés n’ouvrent qu’un lieu ; certains outils s’obtiennent par troc.',
    minutes: 5,
    objectives: ['Savoir ce qu’une clé ouvre', 'Utiliser le troc avant de vendre'],
    body: `33 clés ouvrent chacune un **seul lieu** (19 portes, 14 coffres) ; seuls les criminels masqués s'en servent. La description d'une clé dit ce qu'elle ouvre.

Onze recettes de troc échangent des objets contre outils, cartes, décodeurs, fusibles, grades de police ou une voiture : **avant de vendre un objet, ouvrez sa fiche**.`,
    tips: ['Le receleur ne rachète pas tout : gardez ce qui sert au troc.'],
    checklist: ['Mes clés sont rangées', 'J’ai vérifié les recettes de troc'],
    quiz: [
      q(
        'Combien de lieux une clé ouvre-t-elle ?',
        ['Un seul', 'Tous ceux du quartier', 'Deux'],
        0,
        'Chaque clé ouvre un seul lieu (porte ou coffre).',
      ),
      q(
        'Comment savoir quelle serrure ouvre une clé trouvée ?',
        ['Son nom suffit toujours', 'Le marqueur de la carte indique la serrure', 'Elle ouvre toute porte du quartier'],
        1,
        'Deux clés peuvent porter le même nom : le marqueur de la carte désigne la serrure concernée.',
      ),
    ],
    readingSlugs: ['guide-cles-et-cartes', 'guide-troc-lenny', 'guide-outils-piratage', 'guide-cles-batiments-station-hotel-galerie'],
  },
  {
    slug: 'premiere-base',
    trackId: 'veteran',
    position: 3,
    title: 'Votre première base',
    summary: 'Louer une parcelle, choisir le niveau de titre et protéger son contenu.',
    minutes: 5,
    objectives: ['Connaître les trois niveaux de titre', 'Savoir ce qui se passe en déplaçant une structure'],
    body: `On ne loue qu'une parcelle d'un lotissement qui a un **propriétaire**, avec un titre du niveau du district (100 000 / 800 000 / 2 000 000 $ selon le niveau, après déblocage). Le premier bâtiment est une caravane (10 000 $).

Louer une autre parcelle déplace toute la base. Remplacer une structure fait tomber une partie de son contenu au sol, la déplacer tout son contenu : videz-la d'abord.`,
    tips: ['Videz une structure avant de la déplacer.', 'Fermez la porte d’entrée.'],
    checklist: ['Titre au bon niveau', 'Structures vidées avant déplacement'],
    quiz: [
      q(
        'Que faire avant de déplacer une structure ?',
        ['Rien', 'La vider', 'La vendre'],
        1,
        'Un déplacement fait tomber tout son contenu au sol.',
      ),
    ],
    readingSlugs: ['guide-premiere-base', 'guide-deplacer-base', 'meca-niveau-district', 'astuce-fermer-la-porte'],
  },
  {
    slug: 'cycle-sept-jours',
    trackId: 'veteran',
    position: 4,
    title: 'Le cycle de sept jours et le Wipe',
    summary: 'Ce qui est effacé, ce qui est conservé et comment se préparer.',
    minutes: 5,
    objectives: ['Citer ce que le Wipe efface et conserve', 'Convertir sa richesse en années de peine', 'Préparer le dernier jour'],
    body: `Tous les sept jours, terrains, bases, armes et argent sont effacés et convertis en **années de peine** et en autorité. Cosmétiques, pseudo, tutoriel, réglages et années de peine sont conservés.

Le calcul relevé : 1 an par 500 000 $ confisqués, 40 ans au plus par serveur. Ces années débloquent des tatouages et certains objets.

Avant la fin : dépensez ou blanchissez le liquide, retirez les objets utiles de la base, réclamez le courrier, choisissez le serveur suivant.`,
    tips: ['Plus on possède au Wipe, plus la peine est longue : dépensez en équipement utile.'],
    checklist: ['Liquide dépensé ou blanchi', 'Courrier réclamé', 'Serveur suivant choisi'],
    quiz: [
      q(
        'Que conserve-t-on après un Wipe ?',
        ['Armes et argent', 'Cosmétiques, pseudo et années de peine', 'Rien'],
        1,
        'Cosmétiques, pseudo, tutoriel, réglages et années de peine sont conservés.',
      ),
    ],
    readingSlugs: ['meca-wipe-raid-federal', 'meca-annees-de-peine', 'guide-wipe-checklist', 'guide-cycle-semaine'],
  },
  // ───────────────────────────── Expert
  {
    slug: 'production',
    trackId: 'expert',
    position: 1,
    title: 'Production : culture et cristaux',
    summary: 'Deux chaînes de production, leur coût de démarrage et ce qu’on vend vraiment.',
    minutes: 6,
    objectives: ['Estimer le coût de démarrage', 'Vendre le bon produit'],
    body: `**Culture** : la salle (100 000 $) et sa table (40 000 $, 6 emplacements) lancent la production ; ventilateur, pompe à eau et lampe UV augmentent la croissance (+12, +14 et +24 %).

**Cristaux** : réacteur, concentré, congélateur, cristaux. **Vendez les cristaux, pas la poudre** (30 fois plus). Démarrer coûte environ 170 000 $ (bâtiment 110 000 $, réacteur I 40 000 $, congélateur I 20 000 $).`,
    tips: ['Les productions continuent hors ligne : protégez-les avant de vous déconnecter.'],
    checklist: ['Budget de démarrage réuni', 'Sécurité de la base à jour'],
    quiz: [
      q(
        'Que vendre en priorité dans la chaîne des cristaux ?',
        ['La poudre', 'Les cristaux', 'Le concentré'],
        1,
        'Les cristaux valent environ 30 fois plus que la poudre.',
      ),
    ],
    readingSlugs: ['guide-ferme-grow-room', 'guide-laboratoire-cristaux', 'astuce-monde-continue-hors-ligne'],
  },
  {
    slug: 'grands-braquages',
    trackId: 'expert',
    position: 2,
    title: 'Les grands braquages',
    summary: 'Quatre cibles fixes, chacune avec un outil obtenu par troc.',
    minutes: 5,
    objectives: ['Citer les outils nécessaires', 'Savoir ce qu’on annonce à toute la ville'],
    body: `Quatre cibles fixes demandent chacune un outil obtenu par troc : foret, carte d'identité, découpe-verre, brouilleur. Le braquage de l'exposition automobile est actuellement impossible (le brouilleur n'a pas de source connue).

Le coffre de la banque ne se force qu'avec une **perceuse**, et toute la ville apprend l'effraction ; forcer une vitrine du Grand Hôtel est aussi annoncé. Prévoyez équipement et fuite avant de commencer.`,
    tips: ['Attendez-vous à de la concurrence et à la police quand une effraction est annoncée.'],
    checklist: ['Outil en poche', 'Fuite préparée', 'Équipe répartie (entrée, butin, sortie)'],
    quiz: [
      q(
        'Que faut-il pour forcer le coffre de la banque ?',
        ['Un crochet', 'Une perceuse', 'Un fusible'],
        1,
        'Seule la perceuse force ce coffre.',
      ),
    ],
    readingSlugs: [
      'guide-braquages-majeurs',
      'astuce-coffre-fort-banque-perceuse',
      'astuce-grand-hotel-annonce',
      'guide-grand-hotel-voiture-expo',
      'guide-joueurs-requis-par-braquage',
      'guide-glass-cutter-oeuf-galerie',
    ],
  },
  {
    slug: 'defense-de-base',
    trackId: 'expert',
    position: 3,
    title: 'Défense de base et décodeurs',
    summary: 'Pas de protection hors ligne : fusibles, pièce forte, stockage réparti.',
    minutes: 5,
    objectives: ['Comprendre ce qui protège vraiment', 'Savoir ce que fait un décodeur'],
    body: `Il n'y a **aucune protection hors ligne** : la défense, ce sont des fusibles dans le système de sécurité, une pièce forte, un stockage réparti et un clan. L'argent blanchi est à l'abri.

Le décodeur est un consommable qui retire 1, 3 ou 5 points de défense à un bâtiment (12 s). Plus un bloc contient de fusibles, plus il faut de décodeurs. Forcer un bloc active un blocage de raid.`,
    tips: ['Ne laissez rien de précieux dans une voiture garée dehors : n’importe qui avec un crochet ouvre le coffre.'],
    checklist: ['Fusibles posés', 'Objets précieux répartis'],
    quiz: [
      q(
        'L’argent blanchi en banque est-il à l’abri des voleurs ?',
        ['Oui, jusqu’au Wipe', 'Non', 'Seulement en ligne'],
        0,
        'Les crédits ne peuvent pas être volés avant le prochain Wipe.',
      ),
    ],
    readingSlugs: ['guide-defense-base', 'guide-decodeurs', 'meca-blocage-raid', 'astuce-fusibles-decodeurs'],
  },
  // ───────────────────────────── Commandement
  {
    slug: 'clans-et-districts',
    trackId: 'commandement',
    position: 1,
    title: 'Clans et districts',
    summary: 'Tailles, conditions de fondation et pyramide des taxes.',
    minutes: 5,
    objectives: ['Citer les limites d’un clan', 'Placer les cinq niveaux de la pyramide'],
    body: `Un clan compte jusqu'à **100 joueurs** et n'existe que sur son serveur ; on peut changer de clan pendant un cycle. Fonder un clan exige de l'argent blanchi en banque. Prendre une entreprise exige de gagner un « sit-down » puis un affrontement.

Pyramide : clochard, résident de lotissement, propriétaire de lotissement, propriétaire de district (clan obligatoire), Gouverneur de l'ombre (chef du clan qui tient le district central).`,
    tips: ['Un groupe n’a que 3 joueurs au plus : le clan sert à la coordination plus large.'],
    checklist: ['Argent blanchi pour la fondation', 'Rôles internes clarifiés'],
    quiz: [q('Combien de joueurs au plus dans un clan ?', ['3', '100', '12'], 1, 'Un clan compte jusqu’à 100 joueurs ; un groupe, 3.')],
    readingSlugs: ['guide-clans', 'guide-taxes-pyramide', 'guide-avantages-lotissements', 'guide-colonies-et-bonus-territoire'],
  },
  {
    slug: 'depart-collectif',
    trackId: 'commandement',
    position: 2,
    title: 'Organiser un départ collectif',
    summary: 'Planifier le changement de serveur du clan sans toucher aux finances.',
    minutes: 4,
    objectives: ['Planifier avec /wipe', 'Distinguer planification et Wipe financier'],
    body: `Les serveurs se changent depuis la prison (« Surrender to Feds »), et tout ce que vous possédez est confisqué. Pour que le clan parte ensemble, planifiez : date, serveur si connu (sinon « À déterminer »), message et rôle à notifier.

Sur la plateforme, **planifier un départ ne lance jamais de Wipe** et ne touche pas aux finances du clan : le Wipe financier reste une action distincte, manuelle et à double validation.`,
    tips: ['Changer la date prévient les inscrits et replanifie les rappels.', 'Le rôle est notifié une seule fois, à la publication.'],
    checklist: ['Date confirmée', 'Message clair', 'Rôle à notifier choisi'],
    quiz: [
      q(
        'Planifier un départ collectif remet-il les finances à zéro ?',
        ['Oui', 'Non, jamais'],
        1,
        'Le Wipe financier est une action distincte, manuelle et sécurisée.',
      ),
    ],
    readingSlugs: ['guide-changer-de-serveur', 'meca-regions-et-serveurs', 'guide-wipe-checklist'],
  },
  {
    slug: 'gerer-le-cycle',
    trackId: 'commandement',
    position: 3,
    title: 'Gérer le cycle du clan',
    summary: 'Répartir les semaines, anticiper la liquidation et éviter les pièges.',
    minutes: 5,
    objectives: ['Planifier la semaine', 'Anticiper le dernier jour'],
    body: `Une répartition proposée par un guide de fans : jours 1-2 terrain, 3-4 production, 5-6 politique, jour 7 liquidation. Les durées du cycle sont officielles ; ce découpage jour par jour est une suggestion.

Chaque serveur suit son propre cycle de sept jours. Rappelez à vos membres de dépenser ou blanchir leur liquide et de réclamer leur courrier avant la fin.`,
    tips: ['Les valeurs liées aux correctifs (notamment solo) changent : relisez les fiches « à confirmer ».'],
    checklist: ['Calendrier du cycle partagé', 'Rappel de liquidation envoyé'],
    quiz: [
      q(
        'Le découpage « jours 1-2 terrain… » est-il officiel ?',
        ['Oui', 'Non, c’est une suggestion de guide de fans'],
        1,
        'Seules les durées du cycle sont officielles.',
      ),
    ],
    readingSlugs: ['guide-cycle-semaine', 'guide-wipe-checklist', 'astuce-ne-pas-retarder-wipe', 'guide-strategies-selon-profil'],
  },
];
