import type { Ed } from './types';

/**
 * Recherche 12.6 — guides de joueurs lus à la main le 10/12/2026 sur les domaines autorisés (aucun contournement : les sites
 * qui refusent l'accès automatisé n'ont pas été lus). Toutes les fiches sont « à confirmer » : sources uniques ou de même famille
 * (guides de fans citant l'éditeur), valeurs liées à une version (Early Access). Rien n'est inventé ; chaque désaccord est conservé.
 */
const V = 'guides de novembre-décembre 2026, relus le 10/12/2026';

export const RECHERCHE_12_6: Ed[] = [
  {
    slug: 'guide-armure-et-sacs',
    kind: 'GUIDE',
    category: 'equipement',
    nameEn: 'Body armor tiers and bags',
    nameFr: 'Armures et sacs : paliers, prix et rôle',
    summary:
      'Cinq paliers d’armure (léger 4 000 $ à Bastion 350 000 $) et trois sacs de sport (5 000, 15 000, 40 000 $) : les plaques absorbent les coups avant la santé, le premier sac ajoute 12 emplacements. Le contenu du sac de départ n’est documenté nulle part.',
    difficulty: 'BEGINNER',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'armure',
      'gilet',
      'body armor',
      'armor',
      'plaques',
      'sac',
      'sac à dos',
      'sac de sport',
      'sports bag',
      'bag',
      'backpack',
      'pouch',
      'inventaire',
      'emplacements',
      'léger ou lourd',
    ],
    tags: ['armure', 'sac', 'équipement'],
    src: [
      [
        'powerup-equipement',
        'Paliers et prix d’armure ; sacs de sport 5 k/15 k/40 k ; les coups retirent les plaques avant la santé ; glisser une plaque sur le personnage pour la remplacer.',
      ],
      [
        'gamesfuze-investissements',
        'Sac de sport : 5 000 $ de recherche + 5 000 $ à l’achat chez le marché noir ; le premier sac ajoute 12 emplacements.',
      ],
    ],
    rel: ['guide-equipement-budget', 'guide-choisir-arme', 'guide-armes-prix-par-braquage', 'guide-investissements-prioritaires'],
    body: `## Armure
| Palier | Prix indiqué |
| --- | --- |
| Léger | 4 000 $ |
| Moyen | 15 000 $ |
| Assaut | 70 000 $ |
| Lourd | 140 000 $ |
| Bastion | 350 000 $ |

- Un guide précise pour l'armure légère : **5 000 $ de recherche** puis 4 000 $ à l'achat, pour un seul segment d'armure.
- Les **plaques** reçoivent les coups avant la santé : on les remplace en les glissant sur le personnage ou avec les emplacements rapides.
- « Léger ou lourd ? » n'a pas de réponse officielle : les guides associent le palier à la cible (voir la fiche des chargements par braquage).

## Sacs
- Sacs de sport en trois tailles : **5 000 $, 15 000 $ et 40 000 $**.
- Le premier sac coûte 5 000 $ de recherche + 5 000 $ à l'achat et ajoute **12 emplacements**.
- Choisissez la taille selon la cible. Un guide conseille de choisir la capacité selon le travail plutôt que de toujours prendre le plus cher.

## Ce qui n'est pas documenté
Le **contenu du sac de départ** : aucune des pages lues ne le donne. Ne comptez sur aucune valeur.

## Pourquoi à confirmer
Prix et paliers viennent de guides de fans liés à un correctif ; le jeu est en accès anticipé. Vérifiez dans l'interface d'achat.`,
  },
  {
    slug: 'guide-armes-prix-par-braquage',
    kind: 'GUIDE',
    category: 'equipement',
    nameEn: 'Heist loadouts and weapon prices',
    nameFr: 'Chargements par type de braquage et prix d’armes',
    summary:
      'Un guide propose un chargement par cible (maison, bijouterie, banque, raid de base) et chiffre quelques armes (RC 5.56 : 96 000 $ chez le vendeur, 32 000 $ au marché noir). Le marché noir est nettement moins cher que le vendeur pour les armes citées.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'chargement',
      'loadout',
      'meilleure arme braquage',
      'arme la moins chère',
      'moins chère',
      'cheapest',
      'prix arme',
      'marché noir',
      'RC 5.56',
      'AP Scalar',
      'DP-9',
      'Harris 500',
      'TAG-12K',
    ],
    tags: ['arme', 'chargement', 'prix'],
    src: [
      [
        'powerup-equipement',
        'Chargements par type de cible ; prix RC 5.56 (96 k vendeur / 32 k marché noir) et AP Scalar (345 k / 115 k) ; cadence et dégâts indicatifs.',
      ],
    ],
    rel: ['guide-choisir-arme', 'guide-equipement-budget', 'guide-armure-et-sacs', 'guide-braquages-majeurs'],
    body: `## Chiffres cités (un seul guide)
| Arme | Détail indiqué |
| --- | --- |
| RC 5.56 (fusil d'assaut, épique) | 96 000 $ chez le vendeur, **32 000 $** au marché noir ; 16 dégâts, 667 cps, 55 m, chargeur de 30 |
| AP Scalar (pistolet-mitrailleur légendaire) | 345 000 $ chez le vendeur, **115 000 $** au marché noir ; environ 1 000 cps |
| PDW90 | cadence très élevée (857 cps) |
| Vulture 50 (Mk2) | 36 dégâts, 240 cps |

À budget serré, les deux armes chiffrées sont moins chères au marché noir que chez le vendeur : le guide ne donne pas de prix pour les autres armes, donc aucune « moins chère » absolue ne peut être établie. Ajoutez un silencieux pour éviter les alertes.

## Chargement conseillé par cible (indicatif)
- **Maisons et commerces** : pistolet DP-9 ou CB45, armure légère ou moyenne avec plaques simples, petit sac de sport, crochets, soins.
- **Bijouteries et pharmacies** : fusil RC 5.56 ou KL-545, fumigènes, armure moyenne ou d'assaut, grand sac, munitions et soins.
- **Banques** : RC 5.56 + fusil à pompe Harris 500, plusieurs fumigènes, armure lourde/Bastion avec beaucoup de plaques, foreuses mécaniques, grand sac, véhicule amélioré.
- **Raids de bases** : KL-545 + TAG-12K, grenades aveuglantes, armure Bastion, décodeurs, grand sac, véhicule amélioré.

## Pourquoi à confirmer
Source unique, prix liés à un correctif ; aucun taux de drop ni statistique officielle.`,
  },
  {
    slug: 'guide-cles-batiments-station-hotel-galerie',
    kind: 'GUIDE',
    category: 'cles',
    nameEn: 'Keys by building: Gas Station, Grand Hotel, Art Gallery',
    nameFr: 'Clés par bâtiment : station-service, Grand Hôtel, galerie d’art',
    summary:
      'Types de clés, pièces verrouillées et nombre de mini foreuses requis pour trois bâtiments documentés ; la chaîne « clé verte → petit coffre → clé violette » repose sur l’expérience d’un seul joueur et n’est pas confirmée pour les clés légendaires.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'clé',
      'clés',
      'emplacement des clés',
      'clé de pièce',
      'clé de coffre',
      'room key',
      'safe key',
      'keycard',
      'carte-clé',
      'ID card',
      'station-service',
      'gas station',
      'Grand Hôtel',
      'galerie',
      'clé verte',
      'clé violette',
      'mini foreuse',
    ],
    tags: ['clés', 'coffres', 'bâtiments'],
    src: [
      [
        'gamerblurb-cles',
        'Types de clés (coffre, pièce, carte-clé, carte d’identité, clé de yacht revendable) ; le marqueur de carte indique où la clé s’utilise, pas où en trouver une autre.',
      ],
      [
        'grindnstrat-station',
        'Station-service (centre-ville) : pièce gauche (clé de pièce épique, 1 mini foreuse), pièce droite (légendaire, 2 mini foreuses), petit coffre (clé de coffre).',
      ],
      ['grindnstrat-hotel', 'Grand Hôtel (Sunny Beach) : pièce à carte-clé légendaire, 2 grands coffres, 2 mini foreuses.'],
      ['grindnstrat-galerie', 'Galerie d’art : chambre forte à carte-clé légendaire, 2 grands coffres, 2 mini foreuses.'],
    ],
    rel: [
      'guide-cles-et-cartes',
      'guide-troc-lenny',
      'guide-outils-piratage',
      'guide-glass-cutter-oeuf-galerie',
      'guide-grand-hotel-voiture-expo',
    ],
    body: `## Types de clés
| Type | Ouvre |
| --- | --- |
| Clé de coffre (Safe Key) | des coffres précis dans hôtels, commerces, cafés, habitations |
| Clé de pièce (Room Key) | des pièces réservées (armureries, pharmacies, magasins d'équipement…) |
| Carte-clé (Keycard) | zones spéciales : chambre forte de la galerie, entrepôt du Grand Hôtel |
| Carte d'identité (ID Card) | lieux très protégés : armurerie du commissariat, coffre à lingots de la banque (obtenues au troc) |
| Clé de yacht | simple objet revendable, pas une clé de porte |

Deux clés du même nom peuvent ouvrir des serrures différentes : **le marqueur de la carte** indique la serrure concernée. Il n'existe pas d'emplacement garanti pour chaque clé : on les trouve en fouillant le butin. Un guide compte 33 clés et cartes (14 de coffre, 13 de pièce, 4 cartes-clés, 2 cartes d'identité) ; ce chiffre vient d'une seule page vue en résumé de recherche et n'a pas été relu sur la page.

## Bâtiments documentés
- **Station-service (centre-ville)** : pièce gauche (clé de pièce épique) = 1 grand coffre, 3 meubles, 1 ordinateur, 1 mini foreuse ; pièce droite (légendaire) = 2 grands coffres, 1 meuble, 1 ordinateur, 2 mini foreuses ; un petit coffre à clé de coffre peut contenir une autre clé. Butin possible : brique, pièces automobiles, argent.
- **Grand Hôtel (Sunny Beach)** : pièce à carte-clé légendaire, 2 grands coffres, 2 meubles, 1 ordinateur ; 2 mini foreuses. Butin possible : poudre, alcool, argent.
- **Galerie d'art** : chambre forte à carte-clé légendaire, 2 grands coffres, 1 ordinateur ; 2 mini foreuses. Butin possible : brique, figurine fragile, antiquités bon marché.

## Points gagnés selon l'objet porté
La même activité rapporte des points différents selon le lieu (action camera : +25 à la station-service, +12 au Grand Hôtel, +10 à la galerie ; tablette de code +4 / +2 / +2 ; clé USB +2 partout). Valeurs d'un seul guide.

## Chaîne « clé verte → clé violette » (non confirmée)
Une clé verte lâchée pendant un braquage mènerait à un petit coffre, qui contiendrait parfois une clé violette ouvrant une pièce au hasard. C'est le retour d'**un seul joueur** : taux inconnus, non confirmé pour les clés légendaires et les cartes-clés ; ne la prenez pas pour une méthode garantie.

## Désaccords
- La galerie est située à **Parkside** par un guide et à **Palmside** par un autre (voir « points à confirmer »).
- Plusieurs guides précisent que les butins et coûts changent d'une mise à jour à l'autre.`,
  },
  {
    slug: 'guide-grand-hotel-voiture-expo',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Grand Hotel exhibition car (Buletti Soltempra)',
    nameFr: 'Grand Hôtel : la voiture d’exposition (Buletti Soltempra)',
    summary:
      'Un guide décrit le vol de la Buletti Soltempra exotique avec un brouilleur posé sur la console (3 s de pose, 60 s de piratage que la police peut interrompre, 2 s pour prendre la voiture) ; une autre source ancienne parlait d’un troc de 75 lingots d’or, retiré selon un guide.',
    difficulty: 'EXPERT',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'Soltempra',
      'Buletti',
      'voiture d’exposition',
      'voler une voiture',
      'brouilleur',
      'jammer',
      'Grand Hôtel',
      'peut-on voler une voiture',
    ],
    tags: ['hôtel', 'véhicule', 'brouilleur'],
    src: [
      ['grindnstrat-hotel', 'Étapes du vol, durées (3 s, 60 s, 2 s), brouilleur exotique requis, la police peut interrompre le piratage.'],
      [
        'gamerblurb-troc',
        'Le troc de la Buletti Soltempra (75 lingots d’or) figure dans d’anciennes données mais a été retiré par la mise à jour du 4 novembre.',
      ],
    ],
    rel: ['astuce-grand-hotel-annonce', 'guide-cles-batiments-station-hotel-galerie', 'guide-troc-lenny', 'guide-vehicules-acheter'],
    body: `## Voler la voiture d'exposition (d'après un guide)
1. Entrer au Grand Hôtel et repérer la **console** de la voiture d'exposition.
2. Avoir un **brouilleur** (objet exotique) dans l'inventaire et le poser sur la console (3 secondes).
3. Attendre le **piratage (60 secondes)** : la police peut l'interrompre.
4. Interagir avec la Buletti Soltempra (2 secondes) pour la prendre.

## Réponse à « peut-on voler une voiture ? »
Cette voiture d'exposition est le seul vol de véhicule documenté dans les pages lues. Aucune page lue ne décrit le vol de voitures ordinaires de la rue : ne l'affirmez pas.

## Où trouver le brouilleur ?
La page lue exige un brouilleur exotique mais ne dit pas comment l'obtenir : cela rejoint la fiche des grands braquages, qui note que le brouilleur n'a pas de source connue. Le vol reste donc **non prouvé réalisable**.

## Contradiction conservée
Des données plus anciennes listaient un **troc de 75 lingots d'or** pour la Soltempra ; un guide indique que ce troc a été retiré le 4 novembre. La méthode actuelle (brouilleur) vient d'une seule page ; vérifiez en jeu.`,
  },
  {
    slug: 'guide-collections-liste-ensembles',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Collection sets: item lists',
    nameFr: 'Collections : contenu des ensembles',
    summary:
      'Liste des 34 ensembles de la table de collection (7 de base, 7 supplémentaires, 10 spéciaux, 10 uniques) et gains de la caisse (50 000 / 150 000 / 500 000 $ à la notoriété 1, +5 à +25 % selon le niveau). Complète la fiche du fonctionnement de la table.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'ensemble',
      'ensembles',
      'set',
      'collection de base',
      'collection unique',
      'caisse de collection',
      'objets de collection',
      'liste des collections',
      'collections rares',
    ],
    tags: ['collection', 'ensembles', 'liste'],
    src: [
      [
        'powerup-collection',
        'Liste complète des ensembles, coûts de déblocage (total 579 000 $) et gains de la caisse avec bonus de notoriété (+5/+10/+15/+25 % aux niveaux 2 à 5).',
      ],
    ],
    rel: ['guide-collections', 'astuce-collection-complete', 'guide-cargaison', 'guide-vendre-receleur'],
    body: `## Rappel
Placez les objets exacts d'un ensemble dans la table, appuyez sur « Pack », portez la caisse au contrebandier. Un seul ensemble actif par onglet ; les objets utiles sont marqués dans l'inventaire. Les coûts de déblocage et le fonctionnement sont dans la fiche « Collections et table de collection ».

## Gains de la caisse (notoriété 1)
Ensembles de base et supplémentaires : **50 000 $** ; spéciaux : **150 000 $** ; uniques : **500 000 $**. Bonus de notoriété indiqué : niveau 2 +5 %, niveau 3 +10 %, niveau 4 +15 %, niveau 5 +25 %. Ces bonus recoupent la formule déjà notée dans l'encyclopédie (50 000 → 62 500 $ au niveau 5) : deux guides concordent, aucun test en jeu.

## Ensembles de base (3 objets + paquet ×10)
- Bouteilles Black Pirate, Severka, Happy Forester + alcool ×10
- Bougies, phare de voiture, DW-04 + pièces automobiles ×10
- Ration de campagne, télémètre laser, jumelles + jeu de mousquetons ×10
- Kit de nettoyage d'arme, graisse d'arme, kit de poudre de base + pièces d'armes ×10
- Boucles d'oreilles SUGI, montre PEGIUET, collier CHIPARDI + bijoux fantaisie ×10
- Fiole de compléments, fiole de vaccin, ophtalmoscope + médicaments ×10
- Ordinateur AIR-P, smartphone G-FLOW, casque AIRHEADS + électronique ×10

## Ensembles supplémentaires (3 objets + paquet ×10)
Vin fin / Diamond Breeze / Omega + alcool ; autoradio bon marché / dashcam abordable / dés suspendus + pièces automobiles ; réchaud de camping / briquet Snap-Snap / mousqueton en acier + mousquetons ; gyroscope / boussole moderne / couteau de collection impérial + pièces d'armes ; boucles MAFFI / bague et collier ALON GIA + bijoux ; thermomètre / fiole de drogue illégale / préservatifs Burex + médicaments ; console Key-Ten-Do / casque MS MIC / smartphone D-MAX + électronique.

## Ensembles spéciaux (10 triplets, extraits)
Figurine CollectiToy #3, cigares Old Huba, jeu Mystic Card Chronicles ; bouteille Eclipse, montre PENARAI, collier REFIER ; couteau Cyber, kit de poudre standard, mousqueton renforcé ; volant, dashcam, ordinateur HUBRID ; statuette de divinité, fiole de liquide, glucomètre ; console ZTX, casque DS MAX, bague MAFFI ; bande dessinée DIGITAL SOUL, parfum LACROCAS, préservatifs Zipit ; statuette de divinité, parfum de voiture, porte-clés Racer ; Old Pocket Bottle ×4, multi-outil premium, briquet RedOlive ×2 ; kit professionnel de nettoyage, graisse professionnelle, chronographe balistique.

## Ensembles uniques (10 triplets, extraits)
Couteau Nightfall, briquet SkyDragon, parfum DUCHEE ; ordinateur PD STATION, bobblehead Pit Bull, bague PRIDE ; réchaud haute précision, jeu Joker's Choice, kit de poudre raffiné ; compresseur premium, téléphone Tuver, jumelles tactiques ; bouteille Krystal Authority, montre POLEX, préservatifs Playgirl ; casque Beat Head, mousqueton tactique, contrôleur de drone ; bande dessinée MASK, collier PENARAI, emblème Royal Motors ; magazine OPALINE, boucles AMINA, ampoule cosmétique ; loupes dentaires, graisse synthétique, multi-outil de collection ; CollectiToy x TA, dashcam premium, carte Eason McKinley.

## Pourquoi à confirmer
Une seule page de liste ; des noms d'objets peuvent différer de l'interface (traduction) et le contenu change avec les correctifs. Vérifiez l'ensemble affiché sur la table.`,
  },
  {
    slug: 'guide-investissements-prioritaires',
    kind: 'GUIDE',
    category: 'debutant',
    nameEn: 'What to unlock and buy first',
    nameFr: 'Quoi débloquer et acheter en premier',
    summary:
      'Ordre conseillé par un guide : titre de parcelle de niveau 1 (50 000 $ de recherche + 100 000 $), crochets (5 000 $), sac de sport, établi de cargaison (5 000 + 15 000 $), puis mini foreuse (100 000 $, colonie de niveau 2 requise). Une autre source parle de « documents » pour la parcelle.',
    difficulty: 'BEGINNER',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'investissement',
      'quoi acheter en premier',
      'premier achat',
      'priorité',
      'progression rapide',
      'débloquer',
      'arbre de livraisons',
      'titre de parcelle',
      'crochets',
      'lockpick',
      'établi de cargaison',
      'mini foreuse',
    ],
    tags: ['progression', 'achats', 'priorités'],
    src: [
      [
        'gamesfuze-investissements',
        'Coûts de recherche et d’achat, ordre conseillé ; la recherche ne donne pas l’objet, il faut l’acheter séparément.',
      ],
      [
        'theclick-parcelle',
        'Depuis le 4 novembre, la location de parcelle de niveau 1 demande des documents, pas de l’argent ; niveaux 2 et 3 : documents spéciaux du marché noir.',
      ],
      [
        'neonsect-colonies',
        'Les coûts des documents de terrain, maisons et véhicules ont été relevés le 5 novembre ; lire le prix sur le panneau.',
      ],
    ],
    rel: ['guide-premiers-100k', 'meca-livraisons-arbre', 'guide-premiere-base', 'guide-armure-et-sacs', 'guide-cargaison'],
    body: `## Ordre conseillé (un guide)
1. **Titre de parcelle de niveau 1** : 50 000 $ de recherche dans l'arbre des livraisons + 100 000 $ au marché noir. Il donne un endroit où stocker, garder son argent, blanchir et accéder à la suite.
2. **Crochets** : 5 000 $ de recherche ; ouvrent portes et conteneurs sans déclencher les alarmes, et les coffres de véhicules d'autres joueurs.
3. **Établi de cargaison** : 5 000 $ de recherche + 15 000 $ au marché noir ; permet d'ouvrir les cargaisons à la base.
4. **Sac de sport** : 5 000 $ + 5 000 $, +12 emplacements.
5. Ensuite : meilleur véhicule, armes, armure, défenses de base. **Mini foreuse** : 100 000 $ de recherche, crochets requis, colonie de niveau 2 requise.

La recherche ne donne pas l'objet : il faut aussi l'acheter.

## Désaccord à noter
Un autre guide écrit que depuis le 4 novembre la location de parcelle de niveau 1 se paie en **documents** et non en argent, et que les niveaux 2 et 3 demandent des documents spéciaux du marché noir ; les coûts des documents, maisons et véhicules ont été relevés le 5 novembre. Le « titre de parcelle » du premier guide et les « documents » du second sont probablement le même objet, mais les deux pages ne le disent pas : lisez le panneau devant la parcelle.

## Pourquoi à confirmer
Prix liés au correctif ; aucune source officielle chiffrée.`,
  },
  {
    slug: 'guide-colonies-et-bonus-territoire',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'Settlements, districts and territory bonuses',
    nameFr: 'Colonies, districts et bonus de territoire',
    summary:
      'Résident, propriétaire, district, gouverneur de l’ombre : ce que chaque rang rapporte d’après l’éditeur relayé par deux guides. Aucune source lue ne parle de « postes de contrôle » : c’est un point resté sans réponse.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'colonie',
      'colonies',
      'settlement',
      'poste de contrôle',
      'checkpoint',
      'bonus de colonie',
      'propriétaire de colonie',
      'district',
      'gouverneur de l’ombre',
      'shadow governor',
      'Highlands',
      'taxes',
      'vitesse de blanchiment',
    ],
    tags: ['colonie', 'district', 'taxes', 'clan'],
    src: [
      ['theclick-pyramide', 'Rangs, impôts qui remontent, bonus de blanchiment d’un district, colonie non saisissable avant le wipe.'],
      [
        'theclick-gouverneur',
        'Seul le chef du clan qui tient Highlands est gouverneur ; taux de blanchiment favorables et taxes sur les autres clans.',
      ],
      [
        'neonsect-colonies',
        'Le propriétaire encaisse en personne ; base gratuite sur sa colonie ; impôts des niveaux 2 et 3 relevés le 5 novembre ; nom du propriétaire masqué depuis la mise à jour du 4 décembre.',
      ],
    ],
    rel: ['guide-taxes-pyramide', 'guide-avantages-lotissements', 'guide-clans', 'meca-niveau-district', 'meca-wipe-raid-federal'],
    body: `## Rangs et ce qu'ils rapportent
| Rang | Condition | Avantage cité |
| --- | --- | --- |
| Clochard | départ du motel de Lenny | rien de plus |
| Résident | loue une parcelle dans une colonie qui a un propriétaire | base, entreprises, livraisons, centre de vente, contrebande à prix réduit |
| Propriétaire | achète une colonie entière | impôts sur le blanchiment et les achats du marché noir de ses locataires (à encaisser en personne), base gratuite sur son terrain |
| Propriétaire de district | clan qui contrôle un district | part des impôts des colonies du district + blanchiment plus rapide (mieux dans les districts de haut niveau) |
| Gouverneur de l'ombre | chef du clan qui tient le district central de Highlands | taux de blanchiment favorables, taxe les autres clans de la carte ; un seul par monde |

## Points utiles
- Nul ne peut saisir une colonie avant le wipe, mais cela n'empêche pas les raids sur les bâtiments.
- Les rangs ne s'achètent pas tous avec de l'argent : les deux derniers demandent un clan qui tient du territoire. Le titre de gouverneur appartient au chef, pas à tous les membres.
- Tout est remis à zéro au raid fédéral (7 jours) : un rang appartient au cycle en cours. Tenir Highlands tôt dans le cycle rapporte plus longtemps.
- Le 5 novembre, les impôts des propriétaires de colonies de niveaux 2 et 3 ont été relevés ; depuis le 4 décembre, le pseudo du propriétaire est masqué (détail tronqué sur la page lue).

## Désaccord conservé
Un guide indique qu'un propriétaire de colonie n'a pas besoin de clan, un autre insiste sur la force du clan dès qu'on possède des colonies ; l'éditeur ne réclame un clan que pour le rang de district.

## Points restés sans réponse
- **Postes de contrôle** : aucune des pages lues n'en parle ; aucun bonus ne peut être affirmé.
- Les montants exacts d'impôts et de bonus de blanchiment ne sont pas publiés.`,
  },
  {
    slug: 'guide-voiture-achat-cle-casier',
    kind: 'GUIDE',
    category: 'vehicule',
    nameEn: 'Buying a car, key locker, repairs and modules',
    nameFr: 'Acheter une voiture : clé, casier à clés, réparation et modules',
    summary:
      'Acheter une voiture exige une parcelle avec maison ou garage ; la voiture rouge de départ coûte 50 000 $ à débloquer + 200 000 $ pour la clé, à ranger dans le casier à clés. Les modules se posent sous le capot, dans le coffre ou sous la caisse ; un élévateur évite l’atelier de la ville.',
    difficulty: 'BEGINNER',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'acheter une voiture',
      'première voiture',
      'casier à clés',
      'key locker',
      'clé de voiture',
      'réparer mon véhicule',
      'réparation',
      'atelier de réparation',
      'élévateur',
      'vehicle lift',
      'module',
      'amélioration véhicule',
      'voiture de location',
    ],
    tags: ['véhicule', 'clé', 'réparation'],
    src: [
      [
        'gamerblurb-voiture',
        'Voiture rouge : 50 000 $ de déblocage + 200 000 $ pour la clé = 250 000 $ ; clé à mettre dans le casier à clés dehors ; Lenny garde l’argent pendant qu’on économise.',
      ],
      [
        'theclick-voitures',
        'Parcelle avec maison ou garage requise ; modules sous le capot, dans le coffre ou sous la caisse ; élévateur à la base ou atelier de la ville.',
      ],
    ],
    rel: [
      'guide-vehicules-acheter',
      'meca-coffre-voiture',
      'meca-durabilite',
      'astuce-garage-casier-cles',
      'guide-grand-hotel-voiture-expo',
    ],
    body: `## Acheter sa première voiture
1. Avoir une **parcelle avec une maison ou un garage** (règle de l'éditeur relayée par un guide).
2. À l'ordinateur de la maison : marché noir → véhicules. Pour la voiture rouge montrée en exemple : **50 000 $** de déblocage puis **200 000 $** pour la clé, soit 250 000 $ (les autres véhicules ont d'autres prix).
3. Dehors, placer la clé dans le **casier à clés** : la voiture apparaît devant la propriété. Acheter la clé et la ranger sont deux étapes séparées.
4. Sans maison : la location gratuite au terminal de stationnement.

Pour économiser sans tout porter sur soi, un guide cite la cachette d'argent de Lenny.

## Réparer et améliorer
- Les modules se montent à trois endroits : **sous le capot, dans le coffre, sous la caisse**. Vérifiez que la pièce correspond au point de fixation et à votre voiture personnelle (pas une location).
- Un **élévateur** à la base permet de changer les modules chez soi ; sinon l'atelier de la ville.
- Les guides lus ne donnent pas de procédure de réparation du véhicule plus précise : aucun prix de réparation n'est cité.

## Pourquoi à confirmer
Prix d'un seul exemple, liés au correctif.`,
  },
  {
    slug: 'guide-valeurs-butin',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Loot base values',
    nameFr: 'Valeur de base des butins',
    summary:
      'Valeurs de base suivies par un guide : caisse de collection unique 500 000 $, statue dorée 250 000 $, coffre cher 200 000 $, caisses 150 000 $, coffre portable 100 000 $, sacs de banque 60 000 $. Ce ne sont pas des gains garantis : la notoriété et l’acheteur les font varier.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'valeur du butin',
      'meilleur butin',
      'best loot',
      'sac de banque',
      'statue dorée',
      'coffre portable',
      'valises',
      'caisse de collection',
    ],
    tags: ['butin', 'valeurs'],
    src: [
      [
        'gamerblurb-butin',
        'Valeurs de base suivies ; les montants varient avec la notoriété et le lieu de vente ; aucun taux de drop connu.',
      ],
    ],
    rel: ['guide-vendre-receleur', 'guide-collections', 'guide-gagner-argent', 'meca-notoriete'],
    body: `## Valeurs de base citées
| Butin | Valeur de base |
| --- | --- |
| Caisse de collection unique | 500 000 $ |
| Statue dorée | 250 000 $ |
| Coffre cher | 200 000 $ |
| Caisse de collection rare / caisse de cargaison de valeur | 150 000 $ chacune |
| Coffre portable | 100 000 $ |
| Sac d'argent de banque | 60 000 $ |
| Sac de poudre pure | 40 000 $ |
| Valises (bleue, rouge, blanche) | 25 000 $ chacune |

## À retenir
- Ce sont des **valeurs de base suivies**, pas des gains garantis ; la notoriété et l'endroit de vente font varier le prix.
- Aucun lieu d'apparition fiable ni taux de drop n'est connu pour les plus chères ; ne bâtissez pas la stratégie dessus.
- Deux sacs de banque (120 000 $) battent un coffre portable (100 000 $) si la place le permet : on compare la valeur totale transportée.

## Pourquoi à confirmer
Source unique ; la fiche de la banque cite un autre ordre de grandeur pour le coffre principal (voir « points à confirmer »).`,
  },
  {
    slug: 'guide-joueurs-requis-par-braquage',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'How many players does each heist need?',
    nameFr: 'Combien de joueurs faut-il pour chaque braquage ?',
    summary:
      'Un groupe compte au maximum 3 joueurs. Dumpsters et petits commerces se font seul ; la banque et la galerie sont décrites comme « pour un groupe » par une source, alors qu’un guide détaille l’œuf de la galerie avec un seul découpe-verre. Aucun nombre officiel de joueurs par braquage n’est publié.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: [
      'combien de joueurs',
      'nombre de joueurs',
      'braquage solo',
      'braquage en groupe',
      'le moins de joueurs',
      'fewest players',
      'party size',
      'taille du groupe',
      'braquage en équipe',
    ],
    tags: ['équipe', 'solo', 'braquage'],
    src: [
      [
        'onepiece-argent',
        'Niveaux de difficulté (entrée, intermédiaire, banque et galerie « nécessitent un groupe ») ; aucun gain officiel par cible.',
      ],
      ['theclick-clans', 'Groupe limité à 3 joueurs ; l’éditeur ne prévoit pas de l’agrandir pour l’instant (13 novembre).'],
      ['theclick-braquer', 'En équipe : répartir entrée, transport du butin et couverture de la fuite.'],
    ],
    rel: [
      'guide-braquages-majeurs',
      'guide-jouer-solo',
      'guide-jouer-en-groupe',
      'guide-braquage-petit-commerce',
      'meca-banque-foreuse-et-contradictions',
    ],
    body: `## Ce qui est établi
- Un **groupe** contient au maximum **3 joueurs** ; un clan (jusqu'à 100) ne les regroupe pas dans un même groupe.
- **Entrée de gamme** (poubelles, supérettes) : faisable seul. **Milieu** : bijouteries, station-service, hôtels. **Haut** : banque et galerie d'art, que la source classe « avec un groupe ».
- À plusieurs, répartir : un entre, un porte le butin, un couvre la sortie (conseil de l'éditeur).

## Ce qui ne l'est pas
- L'éditeur ne publie aucun **nombre de joueurs requis par braquage**. La réponse à « lequel demande le moins de joueurs ? » est donc : les petits commerces (un seul joueur suffit) ; pour les autres, aucun minimum officiel.
- Un wiki cité par la fiche des braquages majeurs évoque 12 joueurs ou plus pour la foreuse, ce qui contredit le plafond de 3 par groupe : l'écart n'est pas expliqué.
- L'œuf de la galerie est décrit par un guide comme réalisable avec un découpe-verre, sans mention d'effectif ; l'autre source le range parmi les cibles « de groupe ».

## Pourquoi à confirmer
Classement de la difficulté = avis de fans.`,
  },
  {
    slug: 'guide-erreurs-courantes',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'Common mistakes, including experienced players',
    nameFr: 'Erreurs fréquentes des joueurs, même expérimentés',
    summary:
      'Synthèse de pièges cités par plusieurs guides : laisser l’argent sur le comptoir, ne pas préparer la sortie, tout dépenser avant le raid fédéral, croire que le masque retiré efface le statut, garder le butin trop longtemps, confondre blanchi et protégé du wipe.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V,
    synonyms: ['erreur', 'erreurs', 'erreurs courantes', 'pièges', 'à éviter', 'mistakes', 'conseils joueurs expérimentés', 'ne pas faire'],
    tags: ['erreurs', 'conseils', 'sécurité'],
    src: [
      [
        'onepiece-argent',
        'Argent blanchi protégé des voleurs, pas du raid ; ventes = points de passage dangereux ; variez les points de dépôt.',
      ],
      ['theclick-braquer', 'Argent du comptoir volable ; retirer le masque n’efface pas le statut ; quitter Looty Bay le fait.'],
      [
        'powerup-debutant',
        'Se garer tourné vers la sortie ; un seul sac ; ne pas enchaîner un second objectif ; se rendre plutôt que mourir.',
      ],
      [
        'gamesfuze-raids-hors-ligne',
        'Aucune protection hors ligne : sécuriser chaque bâtiment (fusibles), pas seulement la maison ; les clôtures ne protègent pas.',
      ],
      ['gamesfuze-solo', 'Quitter la ville remet la série de notoriété à zéro : vendre avant de sortir.'],
    ],
    rel: [
      'astuce-arrestation-vs-mort',
      'astuce-pot-de-vin',
      'meca-argent-sale-propre',
      'guide-defense-base',
      'meca-wipe-raid-federal',
      'guide-vendre-receleur',
      'guide-fuir-ville',
    ],
    body: `## Pendant le braquage
- **Ne pas repérer la sortie** avant de mettre le masque : repérez-la en civil, garez la voiture tournée vers la sortie.
- **Rester trop longtemps** : plus la série dure, plus la notoriété monte, donc plus de policiers joueurs. Un seul sac, puis on part.
- **Tout porter** : un criminel qui meurt en ville perd son inventaire ; ne prenez que l'utile.
- **Se battre plutôt que se rendre** : se rendre fait perdre le contenu du sac mais garde l'équipement porté ; la mort perd les deux.
- **Croire que retirer le masque suffit** : seul quitter Looty Bay efface le statut de criminel (et remet la série de notoriété à zéro, donc vendez avant de sortir).

## Après le braquage
- **Laisser l'argent sur le comptoir** du receleur : il peut être volé ou confisqué avant d'être ramassé.
- **Réutiliser toujours le même point de dépôt** : l'éditeur a gardé volontairement plusieurs points de vente dangereux ; variez.
- **Confondre argent blanchi et argent à l'abri du wipe** : le blanchiment protège des autres joueurs, **pas** du raid fédéral hebdomadaire.
- **Tout dépenser ou tout produire juste avant le raid** : plots, bases, armes et argent sont remis à zéro tous les 7 jours (serveur ouvert depuis 7 jours).

## À la base
- **Ne protéger que la maison** : chaque bâtiment (garage, entrepôt…) a son propre système de sécurité ; les clôtures ne sont qu'un obstacle. Aucune protection contre les raids n'existe hors ligne.

## Pourquoi à confirmer
Synthèse de plusieurs guides de fans qui relaient les règles de l'éditeur ; aucun n'est une source officielle directe.`,
  },
];
