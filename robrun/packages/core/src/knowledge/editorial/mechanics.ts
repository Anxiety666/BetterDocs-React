import type { Ed } from './types';
import { V } from './versions';

/** Règles et mécaniques du jeu, une par fiche, avec la source et le niveau de certitude de chaque affirmation. */
export const MECHANICS: Ed[] = [
  {
    slug: 'meca-roles-civil-criminel-policier',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Roles in Looty Bay: Civilian, Criminal, Police Officer',
    nameFr: 'Les rôles à Looty Bay : civil, criminel, policier',
    summary:
      'À chaque entrée en ville vous choisissez : civil (explorer, ne rien perdre), criminel (masque : braquer, mais tout risquer) ou policier. Seuls les criminels portent un masque ; les civils ne peuvent infliger aucun dégât. Quitter la ville efface le statut de criminel.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: ['rôle', 'civil', 'criminel', 'policier', 'masque', 'role', 'civilian', 'criminal', 'mask'],
    tags: ['rôle', 'masque'],
    src: [
      ['kefir-aide', 'Articles « How do I pull off heists in Looty Bay? », « What do I lose when I die? ».'],
      ['steam-2026-10-02', 'La séparation policiers / criminels n’existe qu’à Looty Bay ; on choisit son rôle à chaque entrée.'],
      [
        'robrun-city',
        'Astuces du jeu : seuls les criminels portent un masque ; les criminels peuvent s’entretuer, la police ne tue que les criminels.',
      ],
      ['wikijp-guides', 'Les civils ne peuvent pas infliger de dégâts ; changement de rôle en groupe.'],
    ],
    rel: ['meca-mort-et-pertes', 'guide-premiere-heure', 'guide-devenir-policier'],
    body: `- **Civil** : exploration libre, pas de perte à la mort en ville (sac et équipement conservés), ne peut pas infliger de dégâts. Seul rôle autorisé pour ouvrir un compte en banque.
- **Criminel** : on le devient en mettant le masque. Peut braquer, tuer d’autres criminels, utiliser des clés. Mourir en ville = perdre tout l’inventaire.
- **Policier** : équipement et véhicule fournis par le commissariat ; ne tue que des criminels.

Le choix se refait à chaque entrée en ville. En groupe, tout le monde a le même rôle.`,
  },
  {
    slug: 'meca-mort-et-pertes',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'What you lose when you die',
    nameFr: 'Ce que l’on perd en mourant',
    summary:
      'À Looty Bay un criminel perd tout son inventaire (il peut se rendre pour garder l’équipement porté) ; un civil ne perd rien ; un policier perd seulement l’équipement de service. Dans le désert, mourir fait toujours perdre tout le butin. L’équipement perd aussi de la durabilité.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: ['mort', 'perte', 'mourir', 'inventaire', 'butin', 'death', 'lose', 'die', 'loot'],
    tags: ['mort', 'perte', 'rôle'],
    src: [
      ['kefir-aide', 'Article « What do I lose when I die? ».'],
      ['steam-2026-11-13', 'La durabilité baisse à chaque mort : puits d’objets voulu par l’éditeur.'],
      [
        'wikijp-guides',
        'Usure à la mort selon le rôle : oui pour colonie, criminel, policier, combat de clan ; non pour civil, prisonnier, hub.',
      ],
    ],
    rel: ['meca-roles-civil-criminel-policier', 'guide-fuir-ville', 'meca-durabilite'],
    body: `| Rôle | Mort à Looty Bay | Mort dans le désert |
| --- | --- | --- |
| Civil | Rien (sac et équipement conservés) | Tout le butin perdu |
| Criminel (masqué) | Tout l’inventaire perdu | Tout le butin perdu |
| Policier | Équipement de service seulement | Tout le butin perdu |

Le criminel peut **se rendre** à la police : le sac est confisqué, l’équipement porté reste. Un pot-de-vin accepté permet de tout garder. Quitter le jeu en criminel compte comme une mort.`,
  },
  {
    slug: 'meca-notoriete',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Notoriety levels and bonuses',
    nameFr: 'Notoriété : niveaux et bonus',
    summary:
      'La notoriété monte à chaque infraction pendant une visite en ville et se remet à zéro en sortant. Aux niveaux 1 à 5, le receleur paie +0, +10, +20, +35, +50 % et le contrebandier +0, +5, +10, +15, +25 %. Les niveaux de départ dépendent de la taille du groupe.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['notoriété', 'niveau', 'bonus', 'recherche', 'réputation', 'notoriety', 'level', 'heat', 'authority points'],
    tags: ['notoriété', 'bonus', 'receleur'],
    src: [
      ['kefir-aide', 'Article « What is the Notoriety level? » : monte avec une série de braquages, meilleures affaires et avantages.'],
      ['robrunbase', 'Tableau des multiplicateurs (receleur : vérifié dans les données du jeu ; contrebandier : valeurs de joueurs).'],
      ['wikijp-guides', 'Bonus par niveau et niveaux de départ (build 4055).'],
      ['robrun-run', 'La police réagit à la notoriété ; elle retombe en quittant la ville.'],
    ],
    rel: ['meca-notoriete-points', 'guide-vendre-receleur', 'guide-jouer-en-groupe', 'guide-jouer-solo'],
    body: `| Niveau | Receleur (butin) | Contrebandier (cargaison) |
| --- | --- | --- |
| 1 | +0 % | +0 % |
| 2 | +10 % | +5 % |
| 3 | +20 % | +10 % |
| 4 | +35 % | +15 % |
| 5 | +50 % | +25 % |

## À retenir
- Elle monte avec les infractions **d’une même visite** et retombe quand vous quittez la ville : mettre le butin en sûreté et perdre le bonus sont la même action.
- La police réagit aussi à la notoriété (officiel : « meilleures affaires » **et** plus de perks ; guide de fans : réponse policière croissante).
- Détiennent un bonus : objets cumulables (caméra d’action) qui ne se remplissent qu’à un certain niveau.
- Niveau de départ (build 4055) : solo 4, duo 2, trio 1 — **modifié le 10/12/2026** pour le solo (voir « Notoriété : départ »).

Le jeu ne publie pas les points nécessaires à chaque niveau ni gagnés par action ; le wiki les a extraits des fichiers (voir la fiche des points).`,
  },
  {
    slug: 'meca-notoriete-points',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Notoriety points per action',
    nameFr: 'Notoriété : points par action et niveau de départ',
    summary:
      'Selon le wiki (build 4055) : ouvrir un conteneur donne 15 000 points en solo, tuer un criminel 30 000 ; il faut 800 000 points pour passer du niveau 4 au niveau 5 en solo. Ces valeurs datent d’avant les changements de solo du 10/12/2026.',
    difficulty: 'EXPERT',
    reliability: 'OUTDATED',
    gameVersion: V.wiki,
    outdatedNote:
      'Le 10/12/2026 l’éditeur a fait démarrer les solos au niveau 5 (mode Mixte) et créé un mode Solo temporaire. Les niveaux de départ et le nombre d’actions à accomplir ci-dessous ne sont plus forcément exacts. La lecture « solo / duo / trio » des trois colonnes est une inférence du wiki.',
    synonyms: ['points de notoriété', 'monter en notoriété', 'niveau 5', 'authority points', 'raise notoriety'],
    tags: ['notoriété', 'points'],
    src: [
      [
        'wikijp-guides',
        'Page « Raising Notoriety fast » (build 4055) ; valeurs lues dans la configuration du jeu, colonnes interprétées comme tailles de groupe.',
      ],
      ['steam-2026-12-10', 'Changement du niveau de départ des solos.'],
    ],
    rel: ['meca-notoriete', 'guide-jouer-solo'],
    body: `| Action | Solo | Duo | Trio |
| --- | --- | --- | --- |
| Tuer un criminel / un policier | 30 000 | 25 000 | 25 000 |
| Interrompre une arrestation | 15 000 | 13 000 | 13 000 |
| Ouvrir un conteneur ou un coffre | 15 000 | 12 000 | 12 000 |
| Pirater un tableau d’alarme | 10 000 | 9 000 | 9 000 |
| Déverrouiller un objet, poser un foret, remplir un outil | 10 000 | 8 000 | 8 000 |
| Piller un point de butin, voler un objet posé, casser une caméra | 5 000 | 4 500 | 4 500 |

Tirer, infliger des dégâts et les explosions ne donnent aucun point. En solo (départ niveau 4 au build 4055) il fallait 800 000 points pour le niveau 5, soit environ 54 ouvertures de conteneur ; un coffre à forer compte sans doute deux fois (inférence).`,
  },
  {
    slug: 'meca-wipe-raid-federal',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Federal Raid (the weekly wipe)',
    nameFr: 'Raid fédéral (le Wipe hebdomadaire)',
    summary:
      'Tous les sept jours, terrains, bases, armes et argent sont effacés et convertis en années de peine et en autorité. Cosmétiques, pseudo, tutoriel, réglages et années de peine sont conservés. Chaque serveur a sa propre horloge : il n’y a pas d’heure de Wipe mondiale.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: ['wipe', 'raid fédéral', 'reset', 'remise à zéro', 'federal raid', 'fin de semaine'],
    tags: ['wipe', 'cycle'],
    src: [
      ['kefir-aide', 'Article « What is the Federal Raid (Wipe)? ».'],
      ['steam-2026-10-02', 'Pourquoi chaque semaine ; plus on possède de richesse au Wipe, plus la peine est longue.'],
      ['robrun-run', 'Pas d’heure de Wipe officielle ; les heures 17 h UTC et 20 h ET sont des ouvertures de serveurs neufs.'],
    ],
    rel: ['guide-wipe-checklist', 'guide-cycle-semaine', 'meca-annees-de-peine'],
    body: `## Ce qui est effacé / conservé
| Effacé et converti | Conservé |
| --- | --- |
| Terrains, bases et contenu | Cosmétiques |
| Armes | Pseudo |
| Argent | Avancement du tutoriel |
| | Réglages |
| | Années de peine accumulées |

## Calendrier
Chaque serveur dure **7 jours à partir de son ouverture**. L’éditeur ouvre au moins un serveur neuf par jour et par région (17 h UTC en Europe, 20 h heure de l’Est en Amérique du Nord) : ce sont des **ouvertures**, pas des heures de Wipe. La durée « pourrait évoluer » (annonce du 02/10/2026).

Toute page qui donne « l’heure du Wipe » pour tout le monde invente cette heure.`,
  },
  {
    slug: 'meca-annees-de-peine',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Jail time (years) and authority',
    nameFr: 'Années de peine et autorité',
    summary:
      'Au Wipe ou à une reddition, vos biens sont convertis en années de peine : 1 an par 500 000 $ confisqués, 40 ans au plus par serveur (relevé dans les données). Ces années débloquent des tatouages et certains objets (ex. : AFAK 5 ans, CB45 Mk1 15 ans). Elles sont conservées d’une semaine à l’autre.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.dec4,
    synonyms: ['peine', 'années de prison', 'autorité', 'jail time', 'authority', 'tatouage', 'sentence', 'années'],
    tags: ['peine', 'autorité', 'déblocage'],
    src: [
      ['kefir-aide', 'Le Raid fédéral convertit les biens en années de peine et en autorité ; années conservées.'],
      ['steam-2026-12-04', 'Cumul limité à 40 ans par serveur, plafond journalier de 40 ans maintenu (04/12/2026).'],
      ['rob-run-app', '1 an par 500 000 $, plafonds 40/jour et 1 200 au total (relevés par un site tiers).'],
      ['robrunbase', 'Tableau des objets qui exigent une peine minimale (AFAK 5 ans, CB45 15/25/35 ans…).'],
      [
        'metaforge',
        'Années exigées par objet : 30/140/500 pour les armoires de sécurité, 60 et 275 pour les radios, 75 pour le rotor de course (recoupement).',
      ],
    ],
    rel: ['guide-wipe-checklist', 'meca-wipe-raid-federal', 'guide-changer-de-serveur'],
    body: `## Ce qu’on sait
- Les années de peine **s’accumulent d’un cycle à l’autre** (officiel) et débloquent tatouages et certaines livraisons.
- Plafonds : 40 ans par serveur (mise à jour du 04/12/2026) ; la limite journalière de 40 ans demeure ; le plafond total de 1 200 ans relève d’un site tiers.
- La conversion de 1 an par 500 000 $ vient des données du jeu relayées par un site tiers : l’éditeur confirme les plafonds mais pas la formule.
- Les serveurs « Vétérans » exigent 500 ans de peine (ou 17,99 $ d’achats).

## Quelques paliers (années → déblocage)
| Années | Déblocage |
| --- | --- |
| 5 | AFAK (trousse), tatouage |
| 15 / 25 / 35 | CB45 Mk1 / Mk2 / Mk3 |
| 30 / 140 / 500 | Armoire de sécurité petite / moyenne / grande |
| 60 / 275 | Radio de police (outil / pièce de voiture) |
| 75 | Rotor de course |
| 105 | Système d’alarme |
| 180 / 190 / 200 | STAR-H Mk1 / Mk2 / Mk3 |
| 950 | DRM-14 Mk1 |`,
  },
  {
    slug: 'meca-argent-sale-propre',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Dirty cash vs clean credits',
    nameFr: 'Argent sale et crédits propres',
    summary:
      'L’argent liquide (sale) peut être volé ou confisqué. Le bureau de blanchiment de la base le convertit en crédits bancaires, à l’abri des voleurs jusqu’au Wipe. Les crédits se retirent en liquide aux DAB. Les clans fonctionnent avec des crédits.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: ['liquide', 'argent liquide', 'crédits', 'argent sale', 'argent propre', 'cash', 'credits', 'clean money'],
    tags: ['argent', 'banque'],
    src: [
      ['kefir-aide', 'Articles « Can my money be stolen? », « How do I open a bank account… ».'],
      ['robrun-city', 'Astuces du jeu et page Lenny : les crédits ne peuvent pas être volés, les clans fonctionnent avec.'],
    ],
    rel: ['guide-blanchiment-banque', 'meca-wipe-raid-federal'],
    body: `- **Liquide** : porté ou posé sur un comptoir, il peut être volé par un joueur ou confisqué par la police. Chez Lenny, seul l’argent est conservé (pas les objets).
- **Crédits** : sur le compte bancaire, protégés des voleurs jusqu’au prochain Wipe ; retrait en liquide à un DAB ou au guichet.
- **Blanchiment** : au bureau de votre base. Le propriétaire du lotissement prélève une part.`,
  },
  {
    slug: 'meca-police-fonctionnement',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'How the police work',
    nameFr: 'Fonctionnement de la police',
    summary:
      'Les policiers sont des joueurs avec équipement gratuit, qui arrêtent, confisquent et peuvent bloquer les ponts. Leur nombre dépend du mode de salle (3 à 6). Ils arrêtent plutôt qu’ils ne tuent : ×0,2 de dégâts sur un criminel assommé.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.dec10,
    outdatedNote:
      'Nombre de policiers modifié le 10/12/2026 (mode Mixte : 5 ; mode Solo temporaire : 3) ; l’équipement des policiers a aussi été ajusté (moins de flashbangs).',
    synonyms: ['police', 'flics', 'cops', 'patrouille', 'arrestation', 'confisquer', 'pont', 'radio de police'],
    tags: ['police', 'arrestation'],
    src: [
      ['steam-2026-10-02', 'Les policiers sont une menace sérieuse au début ; leurs gains plus faibles compensent un risque faible.'],
      ['steam-2026-12-10', 'Nombre de policiers : 5 en mode Mixte, 3 en mode Solo ; seuil « Most Wanted » relevé.'],
      ['robrun-city', 'Astuces du jeu : speed-ram, confiscation de sacs et de cargaison, blocage des ponts, radio de police.'],
      ['wikijp-guides', 'Équipement progressif selon l’âge du serveur, réapparitions 15 → 60 s (build 4055).'],
    ],
    rel: ['guide-devenir-policier', 'guide-fuir-ville', 'meca-recherche-most-wanted'],
    body: `- Équipement et transport gratuits en service ; objets personnels interdits pendant le service.
- On peut servir sans badge, mais le meilleur équipement en exige un.
- Les policiers peuvent **éperonner** une voiture de criminel, **confisquer** sacs et cargaison, et **bloquer temporairement** la sortie par les ponts.
- Sur un serveur neuf, la police n’a que des pistolets ; l’équipement s’améliore avec l’âge du serveur.
- Réapparition : 15, 25, 40, 60 s selon les morts consécutives.
- La radio de police montre les patrouilles proches et le fil des évènements de Looty Bay.`,
  },
  {
    slug: 'meca-recherche-most-wanted',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Wanted points and “Most Wanted”',
    nameFr: 'Points de recherche et statut « Most Wanted »',
    summary:
      'Faire tomber un PNJ ou un civil ajoute 1 point de recherche (3 au plus) ; à trois, tout le monde voit votre position. Le 10/12/2026 le seuil a été relevé : on peut agresser davantage de joueurs pacifiques avant d’atteindre ce statut. Viser un employé évite qu’il appelle la police.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.dec10,
    outdatedNote:
      'Seuil de « Most Wanted » modifié le 10/12/2026 pour les joueurs pacifiques ; les trois points restent valables pour les PNJ.',
    synonyms: ['recherché', 'wanted', 'most wanted', 'prime', 'bounty', 'civils', 'PNJ'],
    tags: ['recherche', 'prime', 'civils'],
    src: [
      ['steam-2026-12-10', 'Seuil relevé ; tuer trois PNJ donne toujours rapidement le statut.'],
      ['wikijp-guides', 'Un PNJ ou un civil au sol ajoute 1 point (3 au maximum).'],
      [
        'robrun-city',
        'Astuces du jeu : les violences contre les civils mettent une prime sur votre tête et rendent vos mouvements visibles de tous.',
      ],
      ['robrunbase', 'À trois points, vous êtes « Most wanted » et la ville entière voit où vous êtes.'],
    ],
    rel: ['meca-police-fonctionnement', 'guide-alarmes-cameras', 'guide-fuir-ville'],
    body: `- Viser un employé l’empêche d’appeler la police ; le tuer remplit plus vite la jauge.
- 1 point par PNJ ou civil mis au sol, 3 au maximum ; à 3 vous êtes « Most Wanted » et visible de tous.
- Un policier qui arrête un criminel recherché touche 15 000 $ + 30 % de la valeur de son équipement : vous devenez une cible rentable.
- Une alarme attire la police sur le bâtiment, pas sur vous.`,
  },
  {
    slug: 'meca-livraisons-arbre',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Shipments (the research tree) and Black Market',
    nameFr: 'Livraisons (arbre de recherche) et marché noir',
    summary:
      'Presque tout s’achète au marché noir (portable de Lenny, puis de la base) mais doit d’abord être débloqué dans l’arbre des livraisons (touche H) : chaque nœud demande le précédent, parfois un niveau de district ou un nombre d’années de peine.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['livraisons', 'shipments', 'arbre de Larry', 'recherche', 'marché noir', 'black market', 'débloquer', 'unlock', 'portable'],
    tags: ['déblocage', 'arbre', 'marché noir'],
    src: [
      ['kefir-aide', 'Article « How do I unlock new goods? » : onglet Livraisons (H), niveau du lotissement ou années de peine.'],
      ['robrun-city', 'Page Lenny : 60 nœuds demandent un district de niveau 2, 53 de niveau 3 ; d’autres un minimum d’années de peine.'],
      ['wikijp-guides', 'Page « Which shipments to unlock first » : prix de déblocage et rentabilité (build 4055).'],
      ['metaforge', 'Prix de déblocage, niveau et années exigées pour chaque objet.'],
    ],
    rel: ['meca-annees-de-peine', 'guide-premiere-base', 'meca-niveau-district'],
    body: `## Deux temps
1. **Débloquer** le nœud dans l’arbre (coût en argent ; touche H, ou menu latéral dans le désert, le motel, la ville).
2. **Acheter** l’objet au marché noir (portable de Lenny tant qu’on n’a pas de terrain, puis celui de la base).

Chaque nœud demande le précédent ; certains exigent un district de niveau 2 ou 3, d’autres un minimum d’années de peine.

## Quand un déblocage est-il rentable ?
La boutique de la ville revend la plupart des équipements à **trois fois** le prix du portable (civils seulement). Un déblocage se rembourse dès le premier achat pour : caméra d’action, sac de sport, armure légère, fusible électronique, armure moyenne ; il faut 30 achats pour amortir les sacs de coffre (1 200 $). Voir l’outil « Rentabilité d’un déblocage ».`,
  },
  {
    slug: 'meca-niveau-district',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'District tier (I, II, III) and vendor tier',
    nameFr: 'Niveau de district et niveau de marchand',
    summary:
      'Le niveau du district où se trouve votre terrain (I, II, III) fixe les marchands et les biens accessibles. Sans terrain : niveau I. Pour monter, il faut un titre de terrain du niveau suivant.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['tier', 'niveau', 'district', 'marchand', 'vendor tier', 'district level'],
    tags: ['district', 'marchand'],
    src: [
      ['steam-2026-10-16', 'Les contacts criminels et les biens dépendent du niveau du territoire.'],
      ['robrunbase', 'Sans terrain niveau I ; district 2 niveau II ; district 3 niveau III.'],
      ['wikijp-guides', 'Le titre de niveau 3 ne se vend que sur le portable d’une base de niveau 2 : on monte d’un cran à la fois.'],
    ],
    rel: ['meca-livraisons-arbre', 'guide-premiere-base', 'guide-deplacer-base'],
    body: `- Sans terrain : niveau I. Terrain en district 2 : niveau II ; district 3 : niveau III.
- Plus le niveau est élevé, plus le portable propose d’objets (armes, armures, outils).
- Le titre de niveau 3 ne se vend que sur le portable d’une base de niveau 2 (on monte un cran à la fois).
- Le propriétaire du lotissement prélève une part de ce que vous blanchissez et achetez.`,
  },
  {
    slug: 'meca-coffre-voiture',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Car trunks: storing and lockpicking',
    nameFr: 'Coffres de voiture : rangement et crochetage',
    summary:
      'Tout joueur muni d’un crochet peut ouvrir le coffre de n’importe quelle voiture, partout et à tout moment. Le coffre sert à transporter, pas à stocker. Changer de véhicule fait tomber au sol le contenu de l’ancien coffre.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.oct,
    synonyms: ['coffre', 'trunk', 'crocheter un coffre', 'voler une voiture', 'lockpick trunk'],
    tags: ['coffre', 'crochet', 'véhicule'],
    src: [
      ['steam-2026-10-02', 'Tout joueur peut crocheter et piller le coffre d’un véhicule à tout moment, partout en ville.'],
      ['kefir-aide', 'Article « How do I lockpick a trunk? ».'],
      ['robrun-city', 'Crochetage de 5 s, coffre ouvert 10 min (lecture du code), contenu au sol si on change de véhicule.'],
    ],
    rel: ['lockpick', 'guide-defense-base', 'guide-vehicules-acheter'],
    body: `- Un **crochet** (99 $ au portable de la base) suffit pour ouvrir un coffre ; la clé maîtresse sert aux coffres de joueurs et rangements, pas aux voitures.
- Durée de crochetage : 5 s, coffre « forcé » environ 10 min (valeurs relevées par un site tiers dans le code, **à confirmer**).
- Garez à l’intérieur de vos murs, ne laissez rien de précieux dans le coffre, déchargez à la base.
- Un véhicule volé tout entier n’est possible que par un raid qui efface la base (objet ultra-rare).`,
  },
  {
    slug: 'meca-blocage-raid',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Raid block',
    nameFr: 'Blocage de raid',
    summary:
      'Forcer un bloc de sécurité avec un décodeur donne un accès temporaire aux portes, portails et fenêtres du bâtiment et active un blocage de raid : certaines actions sont interdites à l’intérieur, et la base ne peut ni être modifiée ni déplacée.',
    difficulty: 'EXPERT',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['raid block', 'blocage', 'raid', 'effraction'],
    tags: ['raid', 'base'],
    src: [
      ['robrun-city', 'Astuces du jeu : accès temporaire à toutes les portes, blocage de raid.'],
      ['wikijp-guides', 'Impossible de déplacer ou modifier une base pendant un blocage ; durée inconnue.'],
    ],
    rel: ['guide-decodeurs', 'guide-defense-base', 'guide-deplacer-base'],
    body: `Pendant un blocage : actions limitées à l’intérieur, aucune modification ni déménagement de la base. La **durée n’est pas connue** (non publiée). Les propriétaires peuvent réparer le système de sécurité pour reprendre la main.`,
  },
  {
    slug: 'meca-durabilite',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Durability of weapons and armor',
    nameFr: 'Durabilité des armes et des armures',
    summary:
      '46 armes et 5 armures ont 3 points de durabilité ; elle baisse quand vous êtes assommé ou tué (selon le rôle). Un bouton Réparer existe dans l’inventaire mais son prix n’est pas public ; l’éditeur annonçait une réparation « prévue » le 13/11/2026.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V.wiki,
    outdatedNote:
      'L’éditeur disait le 13/11/2026 qu’aucune réparation n’existait encore ; le wiki (27/11/2026) décrit un bouton « Repair » : vérifier en jeu.',
    synonyms: ['durabilité', 'réparer', 'usure', 'cassé', 'durability', 'repair', 'broken'],
    tags: ['durabilité', 'réparation'],
    src: [
      ['steam-2026-11-13', 'Le matériel perd de la durabilité à chaque mort ; réparation annoncée comme prévue.'],
      ['wikijp-guides', 'Page « Weapon and armor durability » : 3 points, bouton Réparer, prix inconnu.'],
      ['robrun-city', 'Astuce du jeu : l’équipement perd de la durabilité quand on est assommé.'],
    ],
    rel: ['meca-mort-et-pertes', 'guide-choisir-arme'],
    body: `- 46 armes et 5 armures ont 3 points ; munitions, soins, sacs, outils et butin n’en ont pas.
- La durabilité baisse quand vous êtes assommé (astuce du jeu) et à la mort en colonie, en criminel, en policier et en combat de clan ; pas pour les civils, prisonniers et hubs.
- À zéro : « Weapon is broken » / « Body armor is broken ».
- Les plaques d’acier restaurent des segments d’armure, pas la durabilité.`,
  },
  {
    slug: 'meca-anticheat-serveurs',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Anti-cheat measures and restricted servers',
    nameFr: 'Anti-triche et serveurs à accès restreint',
    summary:
      'Plus de 200 000 comptes ont été bloqués avant le 23/11/2026. L’éditeur a ouvert des serveurs séparés : jusqu’à 500 ans de peine ou 17,99 $ d’achats et TPM 2.0 + Secure Boot. Les joueurs de ces serveurs ne croisent pas ceux des serveurs standards.',
    difficulty: 'INTERMEDIATE',
    reliability: 'OFFICIAL',
    gameVersion: V.dec4,
    synonyms: ['anti-triche', 'EAC', 'serveurs vétérans', 'TPM', 'secure boot', 'bannissement matériel', 'cheaters', 'seasoned'],
    tags: ['anti-triche', 'serveur', 'TPM'],
    src: [
      ['steam-anticheat', 'Annonces du 23/11 et du 01/12/2026.'],
      ['steam-2026-12-04', 'Invites étendues pour les erreurs TPM 2.0 / Secure Boot (04/12/2026).'],
      ['kefir-aide', 'Article sur le choix du serveur et l’explication des codes EAC.'],
    ],
    rel: ['guide-changer-de-serveur', 'guide-problemes-techniques', 'guide-regles-et-bannissement'],
    body: `L’anti-triche est la **priorité** de l’éditeur : certaines mécaniques futures sont retardées. Mesures annoncées : blocage de plus de 200 000 comptes (23/11), bannissements matériels envisagés, serveurs séparés à conditions d’accès (01/12), améliorations régulières de l’anti-triche. Les exigences peuvent être ajustées.`,
  },
  {
    slug: 'meca-visite-ville-40-minutes',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'City visit: 40 minutes and building resets',
    nameFr: 'Visite en ville : 40 minutes et réapparition du butin',
    summary:
      'Une visite à Looty Bay dure au maximum 40 minutes (compte à rebours sur les 5 dernières). Un bâtiment braqué se remplit de nouveau au plus tôt 3 minutes après l’avis « Building resets in ».',
    difficulty: 'BEGINNER',
    reliability: 'TO_CONFIRM',
    gameVersion: V.wiki,
    synonyms: ['40 minutes', 'durée', 'réapparition du butin', 'resets', 'timer'],
    tags: ['durée', 'butin'],
    src: [['wikijp-guides', 'Pages « Your first $100,000 », « Playing solo », « Robbing small shops » (build 4055).']],
    rel: ['guide-premiers-100k', 'guide-fuir-ville'],
    body: `La durée de visite et le délai de remplissage viennent d’une seule famille de sources (le wiki de données). Le délai de 3 minutes est un **minimum** : le jeu peut le repousser.`,
  },
  {
    slug: 'meca-cachettes',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Hiding: bushes, cabinets and dumpsters',
    nameFr: 'Se cacher : buissons, armoires, poubelles',
    summary:
      'Caché dans un buisson, une armoire ou une poubelle, ni vous ni votre pseudo ne sont visibles. Depuis le 04/12/2026, on ne peut plus parler en vocal tant qu’on est caché.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.dec4,
    synonyms: ['se cacher', 'cachette', 'poubelle', 'armoire', 'buisson', 'hide', 'dumpster', 'cabinet', 'bush'],
    tags: ['discrétion', 'cachette'],
    src: [
      ['robrun-city', 'Astuces du jeu : armoires et buissons pour attendre la fin d’une menace ; invisible dans une cachette.'],
      ['steam-2026-12-04', 'Plus de voix pendant qu’on est caché (dans une armoire ou une poubelle).'],
      ['robrun-run', 'Fouiller les poubelles donne un peu d’argent : revenu de départ (bonifié le 04/11/2026).'],
    ],
    rel: ['guide-premiere-heure', 'astuce-poubelles'],
    body: `Les cachettes servent à attendre la fin d’une menace ; elles ne protègent pas de tout. Fouiller les poubelles rapporte de l’argent (augmenté par l’éditeur le 04/11/2026) et apprend les ruelles.`,
  },
  {
    slug: 'meca-regions-et-serveurs',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Regions and server schedule',
    nameFr: 'Régions et calendrier des serveurs',
    summary:
      'Deux régions : Europe et Est des États-Unis. Au moins un serveur neuf par jour dans chaque région : 17 h UTC (Europe) et 20 h heure de l’Est. D’autres s’ouvrent à la demande. Chaque serveur suit son propre cycle de sept jours.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.nov4,
    synonyms: ['région', 'EU', 'US', 'heure d’ouverture', 'ouverture des serveurs', 'region', 'server schedule', 'fuseau'],
    tags: ['serveur', 'horaire'],
    src: [
      ['steam-2026-11-04', 'Calendrier des serveurs.'],
      ['wikijp-guides', 'Heures d’ouverture et affichage de la population (Faible, Moyenne, Grande, Pleine).'],
    ],
    rel: ['guide-changer-de-serveur', 'meca-wipe-raid-federal'],
    body: `| Région | Ouverture quotidienne | En UTC |
| --- | --- | --- |
| Europe | 17 h UTC | 17 h |
| Est des États-Unis | 20 h (heure de l’Est) | 01 h le lendemain (hiver) |

Les horaires peuvent être ajustés selon la charge. Les nouveaux serveurs « s’ouvrent aussi automatiquement selon les besoins ». Le jeu vous matche en ville avec des serveurs d’âge de Wipe proche (01/12/2026), mais n’importe quel objet peut apparaître dès les premières minutes.`,
  },
  {
    slug: 'meca-lenny-motel',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Lenny’s Motel',
    nameFr: 'Le motel de Lenny',
    summary:
      'Zone sans arme : point de départ, garde l’argent (pas les objets), blanchit contre commission, loue des voitures, héberge le troc et le portable du marché noir tant que vous n’avez pas de terrain. Ses 27 réponses résument le jeu.',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['Lenny', 'motel', 'hub', 'zone sûre', 'Lenny’s Motel'],
    tags: ['Lenny', 'motel'],
    src: [
      ['kefir-aide', 'Articles sur les premiers pas : Lenny garde l’argent.'],
      ['robrun-city', 'Astuces du jeu : zone sans arme, porte suspecte pour le troc ; 27 questions de Lenny.'],
      ['robrunbase', 'Lenny garde l’argent mais pas les objets.'],
    ],
    rel: ['guide-premiers-pas-evasion-lenny', 'guide-troc-lenny'],
    body: `Services : réponses aux questions, louer une voiture, portable du marché noir, troc à la porte suspecte, commission de blanchiment. Le motel n’est pas un stockage d’objets. Il sert aussi de lobby de serveur (les serveurs se changent en prison).`,
  },
];
