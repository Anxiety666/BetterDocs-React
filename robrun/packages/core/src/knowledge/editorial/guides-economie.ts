import type { Ed } from './types';
import { V } from './versions';

/** Économie, production, base et véhicules. */
export const GUIDES_ECONOMIE: Ed[] = [
  {
    slug: 'guide-gagner-argent',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'How to make money',
    nameFr: 'Gagner de l’argent : toutes les voies',
    summary:
      'Piller et vendre, transporter et revendre de la cargaison, produire à la base, servir comme policier, ou toucher des taxes (propriétaire de lotissement, de district). Chaque voie a son risque : le tableau les compare.',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['argent', 'revenus', 'économie', 'money', 'farm money', 'income', 'rentabilité', 'profit'],
    tags: ['économie', 'revenus', 'comparatif'],
    src: [
      ['kefir-aide', 'Article « How do I make money? » : piller, cargaison, production, police, taxes.'],
      ['robrun-run', 'Échelle de revenus et rééquilibrage du 04/11/2026 (analyse de fans).'],
      ['robrunbase', 'Tableau des chemins de départ et de leurs risques.'],
      ['wikijp-guides', 'Valeurs de cargaison, contrebande, production (build 4055).'],
    ],
    rel: [
      'guide-cargaison',
      'guide-contrebande',
      'guide-ferme-grow-room',
      'guide-laboratoire-cristaux',
      'guide-devenir-policier',
      'guide-taxes-pyramide',
      'guide-premiers-100k',
    ],
    body: `## Les voies d’après l’éditeur
Collecter et vendre du butin, transporter et revendre de la cargaison, produire à la base, rejoindre la police, et — pour les propriétaires de lotissement et les clans qui tiennent un territoire — **percevoir des taxes**.

## Comparatif
| Voie | Ce que l’on fait | Risque | Prérequis |
| --- | --- | --- | --- |
| Braquages | Masque, cible à Looty Bay, receleur | Élevé : mourir en criminel fait perdre sac et équipement | Un masque |
| Cargaison | Porter et vendre aux camions des contrebandiers | Moyen | Véhicule conseillé |
| Production | Ferme, laboratoire, établis | La base peut être attaquée | Terrain et titre |
| Police | Arrestations, confiscations | Faible : vous ne risquez rien de personnel | Place libre |
| Clan et territoire | Taxes de lotissement et de district | Politique | Clan, argent blanchi |

## Valeurs à connaître (base, avant bonus)
- Cargaison vendue : de 10 000 à 500 000 $ la pièce (caisses de collection 50 000 à 500 000 $).
- Contrebande : un établi à 20 000 $, environ 25 000 $ de gain par caisse reconditionnée en 30 min.
- Ferme (6 plants peu communs) : environ 72 000 $ par tour de 3 sacs, 60 min.
- Cristaux (laboratoire peu commun) : 100 000 à 280 000 $ par tour d’environ 2 h.

## Conseil
Le 04/11/2026, les bénéfices des entreprises de base ont fortement augmenté et le plafond du bureau de blanchiment aussi : à budget égal, la production a gagné en intérêt face au pillage.`,
  },
  {
    slug: 'guide-blanchiment-banque',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Bank account, laundering desk and ATMs',
    nameFr: 'Banque, blanchiment et distributeurs',
    summary:
      'Ouvrez un compte à la banque de Looty Bay en civil, puis faites passer l’argent sale par le bureau de blanchiment de votre base. L’argent en banque ne peut pas être volé avant le prochain Wipe ; on le retire aux distributeurs.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: ['banque', 'blanchir', 'blanchiment', 'laundering', 'argent sale', 'compte', 'DAB', 'bank account', 'dirty cash', 'crédits'],
    tags: ['banque', 'blanchiment', 'argent sale'],
    src: [
      ['kefir-aide', 'Articles « How do I open a bank account and why launder money? », « Can my money be stolen? ».'],
      ['steam-2026-10-02', 'L’argent blanchi est protégé des voleurs.'],
      [
        'robrun-city',
        'Astuces du jeu : compte nécessaire pour blanchir, DAB et guichet pour retirer ; taux selon niveau du lotissement et modifications.',
      ],
      ['steam-2026-11-04', 'Capacité du bureau de blanchiment fortement augmentée.'],
    ],
    rel: ['meca-argent-sale-propre', 'guide-taxes-pyramide', 'guide-premiere-base', 'meca-wipe-raid-federal'],
    body: `## Marche à suivre
1. **Ouvrir un compte** à la banque de Looty Bay, **en civil** (impossible masqué).
2. Louer un terrain : votre bureau de blanchiment est livré avec le bâtiment principal (même la caravane en contient un, capacité 5 000 000 $).
3. Déposer l’argent sale dans le bureau : il le convertit en **crédits** sur votre compte (le temps de traitement existe).
4. Retirer, si besoin, de l’argent liquide à n’importe quel **DAB** ou au guichet.

## Ce qui est protégé
L’argent en banque ne peut pas être volé avant le prochain Wipe ; l’argent liquide peut être volé ou confisqué. Les crédits servent aussi à payer les pots-de-vin et à fonder un clan.

## Coûts à connaître
- Le propriétaire d’un lotissement perçoit une taxe sur ce que ses locataires blanchissent (robrun.city : 5 % de l’argent propre, **source unique**).
- Un compteur de billets accélère le blanchiment (trois niveaux ; selon robrun.city, 40 000 / 115 000 / 300 000 $ recherche + achat).
- Tant que vous n’avez pas de terrain, Lenny blanchit contre une commission.`,
  },
  {
    slug: 'guide-cargaison',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Cargo: carrying, selling and opening',
    nameFr: 'Cargaison : porter, vendre ou ouvrir',
    summary:
      'Les caisses se ramassent en ville (170 points d’apparition dans 28 bâtiments) et se vendent au camion du contrebandier (10 000 à 500 000 $ pièce, jusqu’à +25 % de notoriété) ou s’ouvrent sur un établi de cargaison. Dégainer une arme fait lâcher la caisse.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'cargaison',
      'cargo',
      'caisse',
      'contrebandier',
      'smuggler',
      'établi de cargaison',
      'cargo workbench',
      'feuille de cargaison',
    ],
    tags: ['cargaison', 'contrebandier', 'établi'],
    src: [
      ['wikijp-guides', 'Page « Making money with cargo » : points d’apparition, valeurs, durées d’ouverture (build 4055).'],
      ['robrun-city', 'Astuces du jeu : lâcher la caisse en dégainant, coffre de voiture séparé, caisses au sol qui disparaissent.'],
      ['robrun-run', 'Deux sorties : vendre vite ou ouvrir ; établi de cargaison.'],
      [
        'steam-2026-11-04',
        'Démontage et vente de livraisons plus rentables mais plus lents ; la Buletti ne transporte plus de livraisons.',
      ],
    ],
    rel: ['guide-contrebande', 'guide-collections', 'cargo-workbench', 'meca-notoriete'],
    body: `## D’où vient la cargaison
- Les bâtiments de la ville (170 points d’apparition, 28 bâtiments) ; ce qui apparaît où n’est pas dans les données.
- Commissariat : 3 caisses de pièces d’armes (120 000 $ chacune). Banque : 5 sacs d’argent (60 000 $).
- Évènement « Valuable Cargo » : 150 000 $, 14 emplacements possibles.
- Une collection achevée donne une caisse de collection (50 000 à 500 000 $).

## Deux sorties
1. **Vendre telle quelle** au camion du contrebandier (2 à Looty Bay). Chaque livraison remplit une feuille de cargaison ; pleine (5 à 36), elle se vend 60 000 à 300 000 $.
2. **Ouvrir** à l’établi de cargaison de la base (15 000 $) : de 15 min à 1 h ; le contenu n’est pas dans les données.

## Valeurs (avant bonus)
| Catégorie | Variétés | Valeur unitaire | Ouverture |
| --- | --- | --- | --- |
| Collection | 34 | 50 000 – 500 000 $ | 15 min |
| Valeur | 4 | 250 000 $ | — |
| Protégée | 22 | 10 000 – 200 000 $ | 30 min, 1 h |
| Contrebande | 4 | 25 000 – 150 000 $ | 30 min |
| Réactifs | 14 | 10 000 – 75 000 $ | — |
| Poison | 3 | 25 000 – 60 000 $ | 30 min |

## Règles de transport (textes du jeu)
- Dégainer une arme **fait lâcher** la caisse ; la police peut confisquer sacs et caisses.
- Dans un coffre de voiture, la cargaison est rangée à part (jusqu’à 12 emplacements selon modèle et pièces ; la Buletti n’en a aucun).
- Une caisse ou un sac laissés au sol disparaissent après un moment.`,
  },
  {
    slug: 'guide-contrebande',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Contraband: the repack loop',
    nameFr: 'Contrebande : la boucle de reconditionnement',
    summary:
      'Achetez de la cargaison de contrebande abîmée (5 000 à 10 000 $), reconditionnez-la 30 minutes sur un établi de contrebande (20 000 $), revendez la cargaison premium. Les gains par caisse varient de 10 000 à 25 000 $ selon les sources.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V.mix,
    outdatedNote:
      'Les sources divergent sur le coût d’installation (20 000 $ pour l’établi selon les données du jeu ; « environ 40 000 $ au total » selon un guide qui compte aussi la recherche) et sur le profit par lot (25 000 $ calculés contre 10 000 à 20 000 $ « constatés »).',
    synonyms: ['contrebande', 'contraband', 'reconditionner', 'premium', 'établi de contrebande', 'repack', 'workbench'],
    tags: ['contrebande', 'établi', '30 minutes'],
    src: [
      ['wikijp-guides', 'Établi de contrebande 20 000 $, +25 000 $ par caisse, 30 min (build 4055).'],
      [
        'robrun-run',
        'Page « contraband » : 40 000 $ d’installation (recherche + achat), 10 000 – 20 000 $ de profit par lot après installation (rapports de joueurs).',
      ],
      ['metaforge', 'Établi de contrebande : 20 000 $ à l’achat et au déblocage (recoupement).'],
      ['steam-patchs-novembre', 'Avertissement quand on achète de la contrebande sans domicile (20/11/2026).'],
    ],
    rel: ['guide-cargaison', 'contraband-workbench', 'guide-gagner-argent'],
    body: `## La boucle
1. Rechercher puis acheter l’**établi de contrebande** (20 000 $ au catalogue ; recherche 20 000 $).
2. Acheter de la **cargaison de contrebande** chez Lenny, à Looty Bay ou au centre de vente (5 000 à 10 000 $ ; moins cher avec un terrain).
3. La poser sur l’établi : **30 minutes** (un emplacement par établi ; les emplacements dépendent du bâtiment : caravane 1, petite maison 2, manoir 3, atelier 4).
4. Récupérer la cargaison **premium** (environ 35 000 $) et la vendre.

## Ce que valent les chiffres
| Source | Établi | Gain par caisse |
| --- | --- | --- |
| Données du wiki | 20 000 $ | +25 000 $ (écart avec le prix d’achat) |
| Rapports de joueurs (robrun.run) | ~40 000 $ avec recherche | 10 000 – 20 000 $ après coûts |

Ces deux séries ne se contredisent pas forcément (marge théorique contre transport, bonus et pertes), mais **aucune n’est vérifiée en jeu par nous**.

## Risques
- Une caisse portée est visible ; dégainer la fait lâcher et la police peut la saisir.
- Le Raid fédéral efface la cargaison et l’argent : ne gardez pas de stock en fin de semaine.
- Depuis le 20/11/2026, un avertissement s’affiche si vous achetez de la contrebande sans domicile (non reconditionnable).`,
  },
  {
    slug: 'guide-collections',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Collections and the Collection Table',
    nameFr: 'Collections et table de collection',
    summary:
      'La table de collection assemble des objets en une caisse qui rapporte 50 000 à 625 000 $ : bien plus que la revente séparée. 34 ensembles en 4 groupes ; débloquer l’ensemble coûte environ 579 000 $ en recherche et achat.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V.base,
    synonyms: ['collection', 'table de collection', 'ensemble', 'set', 'caisse de collection', 'Collection Table'],
    tags: ['collection', 'caisse', 'rentabilité'],
    src: [
      [
        'robrunbase',
        'Guide « collections » : 34 ensembles, coûts de déblocage, tableau de paiement. Les coûts de recherche divergent selon les sources du guide lui-même.',
      ],
      ['wikijp-guides', 'Cargaison : une collection achevée donne une caisse de 50 000 à 500 000 $ (recoupement partiel).'],
      ['robrun-city', 'Astuce du jeu : les objets nécessaires à la collection en cours sont marqués d’une icône.'],
    ],
    rel: ['guide-vendre-receleur', 'guide-cargaison'],
    body: `## Fonctionnement
On place les objets d’un ensemble dans la table, on appuie sur « Pack » : une caisse de cargaison apparaît sur la table, à porter au contrebandier. Le prix dépend du type de caisse.

## Déblocage (chaîne stricte dans l’arbre de Larry)
| Étape | Débloque | Recherche | Achat | Caisse paie |
| --- | --- | --- | --- | --- |
| Table de collection | Ensembles de base (7) | 5 000 $ | 15 000 $ | 50 000 $ |
| Collection supplémentaire | Supplémentaires (7) | 25 000 $ | 34 000 $ | 50 000 $ |
| Collection spéciale | Spéciaux (10) | 50 000 $ | 100 000 $ | 150 000 $ |
| Collection unique | Uniques (10) | 100 000 $ | 250 000 $ | 500 000 $ |

Les montants de recherche divergent selon les sources : **valeurs approximatives**.

## Par où commencer
Les ensembles de base et supplémentaires demandent 3 objets plus un paquet ×10 (alcool, pièces détachées, électronique…) ; le même paquet sert aux deux groupes. Visez ensuite les ensembles spéciaux (150 000 $) puis uniques (500 000 $, le plus simple à réunir est « Unique 1 »).

## Bonus de notoriété (confirmé par un second guide, non testé en jeu)
La caisse de base vaut 50 000 / 52 500 / 55 000 / 57 500 / 62 500 $ aux niveaux 1 à 5.

## Réserves
- Dégainer une arme ferait lâcher la caisse (rapports de joueurs, non confirmé dans les données).
- Certains noms d’objets ne correspondent pas à leur icône : fiez-vous aux indices de la table.`,
  },
  {
    slug: 'guide-ferme-grow-room',
    kind: 'GUIDE',
    category: 'production',
    nameEn: 'Farming: Grow Room and upgrades',
    nameFr: 'Ferme : salle de culture et améliorations',
    summary:
      'La salle de culture (100 000 $) et sa table (40 000 $, 6 emplacements) lancent la production ; ventilateur, pompe à eau et lampe UV augmentent la croissance (+12, +14, +24 %). Vendez le plant mûr pour de l’argent vite, les sacs sur la durée.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'ferme',
      'culture',
      'plants',
      'buissons',
      'grow room',
      'farming',
      'lampe UV',
      'ventilateur',
      'pompe à eau',
      'sacs de récolte',
    ],
    tags: ['production', 'ferme'],
    src: [
      ['robrunbase', 'Guide « farming » : ordre d’achat, bonus de croissance, valeurs des plants et des sacs (25/11/2026).'],
      [
        'metaforge',
        'Prix d’achat de la salle (100 000 $), de la table (40 000 $), du ventilateur (25 000 $), de la pompe (70 000 $) et de la lampe (250 000 $) identiques.',
      ],
      ['wikijp-guides', 'Ferme de départ : 140 000 $ pour 6 plants peu communs, environ 72 000 $ par tour de 3 sacs (60 min).'],
    ],
    rel: ['guide-laboratoire-cristaux', 'guide-gagner-argent', 'grow-room', 'grow-table', 'uv-lamp'],
    body: `## Ordre d’achat
Tout se recherche dans l’arbre de Larry (branche Production) et s’achète au portable de la base ; il faut un terrain.
1. Salle de culture — 100 000 $
2. Table de culture — 40 000 $ (6 emplacements, cycle de 36 s, récolte de 5 s)
3. Ventilateur — 25 000 $ (+12 % de croissance)
4. Pompe à eau — 70 000 $ (+14 %)
5. Lampe UV — 250 000 $ (+24 %, la plus chère : seule, elle ne sert à rien)

## Vendre quoi, à qui
- **Plant** (en croissance ou mûr) : acheté par le contrebandier comme cargaison ; un plant mûr vaut 1,5 fois un plant en croissance.
- **Sacs de récolte** : achetés par le receleur ; un sac doré vaut deux sacs verts.

| Rareté | Plant mûr niv. 1 | Plant mûr niv. 5 | Sac niv. 1 | Sac niv. 5 |
| --- | --- | --- | --- | --- |
| Verte | 30 000 $ | 37 500 $ | 4 000 $ | 6 000 $ |
| Violette | 45 000 $ | 56 250 $ | 6 000 $ | 9 000 $ |
| Dorée | 60 000 $ | 75 000 $ | 8 000 $ | 12 000 $ |

## Plant ou sacs ?
Selon des joueurs, un plant donne 2 à 4 sacs et repousse. À 3 sacs par récolte, un plant doré mûr équivaut à ~3 récoltes ; au-delà, les sacs gagnent. **À confirmer en jeu.** Besoin d’argent tout de suite : vendez le plant ; vous farmez plusieurs jours : vendez les sacs, **après avoir monté de niveau** (+50 % au receleur au niveau 5).

## Bonus de lotissement
Un réservoir voisin donne 50 % de chances de 1 à 2 sacs en plus à chaque récolte (voir « Avantages des lotissements »).`,
  },
  {
    slug: 'guide-laboratoire-cristaux',
    kind: 'GUIDE',
    category: 'production',
    nameEn: 'Laboratory: reagents, crystals and modules',
    nameFr: 'Laboratoire : réactifs, cristaux et modules',
    summary:
      'Réacteur → concentré → congélateur → cristaux : vendez les cristaux, pas la poudre (30 fois plus). Démarrer coûte environ 170 000 $ (bâtiment 110 000 $, réacteur I 40 000 $, congélateur I 20 000 $).',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['laboratoire', 'cristaux', 'réacteur', 'congélateur', 'poudre', 'concentré', 'lab', 'crystals', 'reagents', 'module'],
    tags: ['production', 'laboratoire'],
    src: [
      ['robrunbase', 'Guide « lab » : chaîne, ordre d’achat, valeurs par rareté (25/11/2026).'],
      ['metaforge', 'Prix du laboratoire (110 000 $), du réacteur I (40 000 $) et du congélateur I (20 000 $) identiques.'],
      ['wikijp-guides', 'Laboratoire de départ : 170 000 $ ; 100 000 à 280 000 $ par tour (~2 h).'],
    ],
    rel: ['guide-ferme-grow-room', 'chemical-laboratory', 'chemical-reactor-1', 'industrial-freezer-1', 'guide-avantages-lotissements'],
    body: `## La chaîne
Bidons de réactifs → le réacteur les cuit → **concentré** de rareté aléatoire (vert, violet, doré) → le congélateur industriel produit des **cristaux** (le produit le plus précieux) → option : la table de laboratoire les broie en poudre.

## À acheter, dans l’ordre
1. Laboratoire chimique — 110 000 $ (maison et terrain nécessaires)
2. Réacteur I — 40 000 $ (le congélateur ne se débloque qu’après)
3. Congélateur I — 20 000 $
4. Moteur industriel — 20 000 $ : le module le moins cher pour augmenter la chance de concentré rare.

Améliorer le congélateur ajoute des **emplacements**, pas de la vitesse (cycle de 360 s à tout niveau) ; la vitesse vient des modules (évaporateur amélioré +11,7 %, réfrigérant de qualité +13 %).

## Valeurs (niveau de notoriété 1)
| Rareté | Concentré | Cristaux | Poudre |
| --- | --- | --- | --- |
| Verte | 10 000 $ | 30 000 $ | 1 000 $ |
| Violette | 15 000 $ | 45 000 $ | 2 000 $ |
| Dorée | 25 000 $ | 75 000 $ | 4 000 $ |

## Risques
La fumée au-dessus du bâtiment signale que le laboratoire tourne. Interrompre une cuisson ferait perdre le réactif (selon des joueurs). Dégainer une arme fait lâcher la cargaison.`,
  },
  {
    slug: 'guide-premiere-base',
    kind: 'GUIDE',
    category: 'base',
    nameEn: 'Renting a plot and building a base',
    nameFr: 'Louer un terrain et construire sa base',
    summary:
      'On ne loue qu’une parcelle d’un lotissement qui a un propriétaire, avec un titre de terrain du niveau du district (100 000 / 800 000 / 2 000 000 $, après déblocage). Le premier bâtiment est une caravane (10 000 $).',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'base',
      'terrain',
      'parcelle',
      'lotissement',
      'caravane',
      'titre de terrain',
      'plot',
      'land plot title',
      'settlement',
      'trailer',
      'maison',
    ],
    tags: ['base', 'terrain', 'titre'],
    src: [
      ['kefir-aide', 'Articles « How do I rent a plot for my base? », « How do I unlock new goods? ».'],
      ['wikijp-guides', 'Titres, bâtiments principaux, budgets types, plafonds de blanchiment (build 4055).'],
      ['metaforge', 'Prix des titres de terrain et des bâtiments identiques (recoupement).'],
      ['steam-2026-11-04', 'Les titres de niveau 1 et les locations de terrain se paient en documents (titres) plutôt qu’en argent.'],
    ],
    rel: ['guide-defense-base', 'guide-deplacer-base', 'guide-taxes-pyramide', 'guide-premiere-heure', 'land-plot-title-1', 'trailer'],
    body: `## Les étapes
1. Débloquer un **titre de terrain** du niveau du district (livraisons, touche H).
2. Utiliser le titre sur une parcelle libre d’un lotissement **qui a un propriétaire** (panneau de location, contrat).
3. Poser un bâtiment principal : il comprend bureau de blanchiment, armoires de soins et établis.

## Prix (catalogue, recoupés avec MetaForge)
| Titre | Pour | Déblocage | Achat |
| --- | --- | --- | --- |
| Titre de terrain niv. 1 | district 1 | 50 000 $ | 100 000 $ |
| Titre de terrain niv. 2 | district 2 | 200 000 $ | 800 000 $ |
| Titre de terrain niv. 3 | district 3 | 1 000 000 $ | 2 000 000 $ |
| Titre de lotissement | acheter tout un lotissement | — | 200 000 / 2 000 000 / 6 000 000 $ |

## Bâtiments principaux (build 4055)
| Bâtiment | Prix | Capacité du bureau de blanchiment | Armoires de soins | Établis | Défense (base–max) |
| --- | --- | --- | --- | --- | --- |
| Caravane | 10 000 $ | 5 000 000 $ | 1 | 1 | 5–50 |
| Petite maison | 600 000 $ | 50 000 000 $ | 2 | 2 | 15–150 |
| Manoir | 1 500 000 $ | 100 000 000 $ | 3 | 3 | 30–240 |

Le manoir est dans les données mais ne figure sur aucun portable ni aucune livraison. Une parcelle accepte deux annexes ; un lotissement compte 10 parcelles.

## Niveau du district
Le niveau du district où se trouve votre terrain fixe les contacts criminels et les biens que vous pouvez acheter. Vous pouvez déplacer toute la base à tout moment.`,
  },
  {
    slug: 'guide-deplacer-base',
    kind: 'GUIDE',
    category: 'base',
    nameEn: 'Moving or rebuilding your base',
    nameFr: 'Déplacer ou reconstruire sa base',
    summary:
      'Louer une autre parcelle déplace toute la base avec vous (impossible pendant un blocage de raid). Remplacer une structure fait tomber une partie de son contenu au sol, la déplacer tout son contenu : videz-la d’abord. Maximum 4 modifications par 30 s.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['déménager', 'déplacer', 'reconstruire', 'move base', 'rebuild', 'raid block'],
    tags: ['base', 'déménagement'],
    src: [
      ['wikijp-guides', 'Page « Moving or rebuilding your base » (build 4055).'],
      ['steam-2026-10-16', 'On peut déplacer toute la base et son contenu à tout moment.'],
      ['robrun-city', 'Astuces du jeu : la carte d’un lotissement montre les parcelles libres.'],
    ],
    rel: ['guide-premiere-base', 'guide-defense-base'],
    body: `## Comment déménager
Louer une autre parcelle déplace **toute la base et son contenu** ; l’ancienne parcelle est abandonnée. Impossible tant qu’un blocage de raid est actif (le temps restant s’affiche).

## Ce qui tombe au sol
- Remplacer une structure : une partie du contenu tombe au sol.
- Déplacer une structure : tout son contenu tombe, récupérable par n’importe qui.
- Déplacer un réacteur interrompt la production, lâche sa cargaison et perd le réactif.
Videz les bâtiments avant toute manipulation.

## Limites
4 modifications de bâtiment par 30 s ; rien n’est modifiable pendant un blocage de raid. Le titre est-il consommé ou rendu ? Non précisé dans les données. Changer d’état (serveur) avec ses biens est annoncé « en développement ».`,
  },
  {
    slug: 'guide-defense-base',
    kind: 'GUIDE',
    category: 'base',
    nameEn: 'Defending your base from raids',
    nameFr: 'Défendre sa base contre les raids',
    summary:
      'Aucune protection hors ligne : la défense, ce sont des fusibles dans le système de sécurité, une pièce forte, un stockage réparti et un clan. L’argent blanchi est à l’abri. Effacer totalement une base exige un objet de butin extrêmement rare.',
    difficulty: 'INTERMEDIATE',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: ['défense', 'raid', 'protéger', 'fusible', 'sécurité', 'attaque', 'base defense', 'fuse', 'security system'],
    tags: ['défense', 'fusibles', 'raid'],
    src: [
      ['kefir-aide', 'Articles « How do I protect my base from raids? », « How do I raid other players’ bases? ».'],
      ['steam-2026-10-02', 'Pas de protection hors ligne ; l’argent blanchi est protégé ; effacer une base exige un objet très rare.'],
      ['robrun-city', 'Astuces du jeu : niveau de défense de base, fusibles non détruits, blocage de raid.'],
      ['wikijp-guides', 'Fusibles +1/+3/+5 et décodeurs nécessaires par bâtiment (build 4055).'],
    ],
    rel: ['guide-decodeurs', 'guide-clans', 'guide-premiere-base', 'meca-argent-sale-propre'],
    body: `## Les principes officiels
- **Fusibles** dans le système de sécurité : les attaquants perdent bien plus de temps et de ressources. Chaque structure a son propre bloc de sécurité et un niveau de défense de base.
- Les **modules de défense** alertent vos alliés pendant une attaque.
- Les fusibles **ne sont pas détruits** par une effraction ; après réparation, la protection revient.
- Une effraction par décodeur ouvre temporairement portes, portails et fenêtres, puis active un **blocage de raid**.
- L’argent blanchi est à l’abri des voleurs ; toute structure survivante peut être reconstruite.

## Valeurs (build 4055)
Fusibles électroniques : +1 (20 000 $), +3 (100 000 $), +5 (250 000 $) ; un bunker voisin ajoute +3. Défense maximale : caravane 50, petite maison 150, manoir 240.

## Conseils de fans (non officiels)
Défense en couches : barrières lentes en périphérie, deux chemins d’entrée, pièce forte au centre, stockage réparti. Ne gardez rien de précieux dans un coffre de voiture. Une base qui ne contient rien d’intéressant n’est pas raidée.`,
  },
  {
    slug: 'guide-decodeurs',
    kind: 'GUIDE',
    category: 'base',
    nameEn: 'Decoders: raiding and upgrading',
    nameFr: 'Décodeurs : attaquer une base et les améliorer',
    summary:
      'Le décodeur est un consommable qui retire 1, 3 ou 5 points de défense à un bâtiment (12 s). Aucun vendeur n’en propose : butin ou troc. Un décodeur violet s’obtient par 3 verts + 10 000 $ ; le doré n’a pas de recette.',
    difficulty: 'EXPERT',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['décodeur', 'decoder', 'raid', 'effraction', 'breacher', 'attaquer une base'],
    tags: ['décodeur', 'raid', 'troc'],
    src: [
      ['wikijp-guides', 'Page « Decoders » : points de défense retirés, prix, recettes (build 4055).'],
      ['robrunbase', 'Prix de revente 1 000–1 500 / 5 000–7 500 / 40 000–60 000 $.'],
      ['metaforge', 'Prix de revente 1 000 / 5 000 / 40 000 $ (recoupement).'],
      ['kefir-aide', 'Article « How do I raid other players’ bases? ».'],
    ],
    rel: ['guide-defense-base', 'guide-troc-lenny', 'decoder-1', 'decoder-2', 'decoder-3'],
    body: `## Fonctionnement
Un décodeur est à usage unique. Il retire à la structure visée **1, 3 ou 5** points de défense (selon sa qualité) en 12 s. Les propriétaires réparent le système pour reprendre le contrôle ; il faut donc agir vite.

| Décodeur | Points retirés | Revente | Obtention |
| --- | --- | --- | --- |
| Peu commun | 1 | 1 000 $ | butin uniquement |
| Épique | 3 | 5 000 $ | troc : 3 peu communs + 10 000 $, ou 1 caméra d’action violette remplie |
| Légendaire | 5 | 40 000 $ | butin uniquement |

## Combien en faut-il ?
Pour mettre à zéro la défense d’un bâtiment principal, sans fusible / avec tous les fusibles au maximum :
| Bâtiment | Défense | 1 pt | 3 pts | 5 pts |
| --- | --- | --- | --- | --- |
| Caravane | 5 / 50 | 5 / 50 | 2 / 17 | 1 / 10 |
| Petite maison | 15 / 150 | 15 / 150 | 5 / 50 | 3 / 30 |
| Manoir | 30 / 240 | 30 / 240 | 10 / 80 | 6 / 48 |

(Le tableau suppose que l’accès s’ouvre exactement à zéro, ce que les données n’écrivent pas.)

## Avant de troquer
Trois décodeurs verts valent 3 000 à 4 500 $ à la revente ; le troc coûte 10 000 $ en plus pour un objet à 5 000–7 500 $ : ça ne se justifie que pour l’utiliser en raid.`,
  },
  {
    slug: 'guide-vehicules-acheter',
    kind: 'GUIDE',
    category: 'vehicule',
    nameEn: 'Cars: which one to buy first and what to upgrade',
    nameFr: 'Véhicules : lequel acheter d’abord, quoi améliorer',
    summary:
      'Deux lignées : rapide (Fukurou Tensa → Royal E → Longhorn Wild → Buletti Soltempra) et cargaison (Longhorn Van → Titan → Royal J). Il faut débloquer les voitures précédentes, pas les acheter. La Longhorn Van porte le plus de cargaison.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'voiture',
      'véhicule',
      'auto',
      'meilleure voiture',
      'Longhorn Van',
      'Fukurou Tensa',
      'cars',
      'vehicles',
      'buy a car',
      'tuning',
      'hélicoptère',
    ],
    tags: ['véhicule', 'achat', 'tuning'],
    src: [
      ['wikijp-guides', 'Pages « Which car to get » et « Car tuning » (build 4055).'],
      ['robrunbase', 'Guide « cars » : deux chaînes, meilleur véhicule par usage.'],
      ['metaforge', 'Prix d’achat et de déblocage de 8 véhicules et 16 pièces identiques (recoupement).'],
      ['kefir-aide', 'Location gratuite au terminal ; achat avec un terrain.'],
    ],
    rel: ['guide-helicoptere', 'longhorn-van', 'fukurou-tensa', 'buletti-soltempra', 'meca-coffre-voiture'],
    body: `## Avant d’avoir une voiture
Louez gratuitement une **Fukurou Spark** (2 places, 1 emplacement de cargaison, non améliorable) à un terminal. Un véhicule appelé apparaît après 2,5 s ; Looty Bay compte 18 terminaux.

## Les deux lignées
- **Rapide** : Fukurou Tensa (200 000 $) → Royal E (1 000 000 $, niv. 2) → Longhorn Wild (4 500 000 $, niv. 3) → Buletti Soltempra (10 000 000 $, niv. 3).
- **Cargaison** : Longhorn Van (180 000 $) → Longhorn Titan (900 000 $, niv. 2) → Royal J (4 000 000 $, niv. 3).

## Choisir
| Besoin | Véhicule | Données |
| --- | --- | --- |
| Moins cher à posséder | Longhorn Van | 230 000 $ déblocage + achat ; cargaison 6 → 12 ; 76 km/h |
| Plus rapide | Buletti Soltempra | 115 km/h (129 réglée) ; 0 cargaison ; 12 750 000 $ au total |
| Rapide avec cargaison | Longhorn Wild | 106 km/h (118) ; cargaison 1 → 3 |
| Équipage de quatre | Royal E | 91 km/h ; 4 places |

## Améliorations
Commencez par le **calculateur moteur (ECU)** : 14 000 $ (déblocage 30 000 $), vitesse maximale +4 à +6,8 km/h. Les pièces posées sont conservées à votre mort. Les pièces de niveau III coûtent des centaines de milliers de dollars : attendez une voiture haut de gamme. Boutique de la ville : mêmes pièces à 3 fois le prix, réservée aux civils.

## Garages
Garage (25 000 $), grand garage (70 000 $, district niv. 2), héliport (500 000 $, district niv. 2).`,
  },
  {
    slug: 'guide-helicoptere',
    kind: 'GUIDE',
    category: 'vehicule',
    nameEn: 'Getting a helicopter',
    nameFr: 'Obtenir un hélicoptère',
    summary:
      'Le Romanov R8 est le seul hélicoptère achetable : 2 000 000 $ de déblocage, 10 000 000 $ d’achat, plus un héliport (500 000 $ ; 255 000 $ de déblocages) : 12 755 000 $ au total, avec une base en district de niveau 3.',
    difficulty: 'EXPERT',
    reliability: 'TO_CONFIRM',
    gameVersion: V.wiki,
    outdatedNote:
      'L’aide officielle dit que l’hélicoptère n’est achetable que si votre base est « dans le district central » ; le wiki parle d’un district de niveau 3. Les deux ne se contredisent pas forcément mais les termes diffèrent.',
    synonyms: ['hélicoptère', 'hélico', 'helicopter', 'Romanov R8', 'héliport', 'helipad'],
    tags: ['hélicoptère', 'luxe'],
    src: [
      ['wikijp-guides', 'Page « Getting a helicopter » (build 4055).'],
      ['kefir-aide', 'Article « How do I get a helicopter? » : base dans le district central.'],
      ['metaforge', 'Prix du Romanov R8 (10 000 000 $) et de l’héliport (500 000 $) identiques.'],
    ],
    rel: ['guide-vehicules-acheter', 'romanov-r8', 'helipad'],
    body: `## Étapes
1. Débloquer le Romanov R8 par livraison (2 000 000 $, sans prérequis, base en district niveau 3).
2. L’acheter au portable de la base : 10 000 000 $.
3. Placer un **héliport** (500 000 $) ; ses 4 déblocages (outil, garage, grand garage, héliport) coûtent 255 000 $.

## Ce qu’il fait
4 places, pas de coffre ni de cargaison. Monte à 35 m/s, descend à 15 m/s ; la portance faiblit à partir de 175 m, plafond 210 m. Looty Bay compte 1 terminal d’héliport et 16 points d’arrivée aériens (100–118 m d’altitude). Deux schémas de commande (Basic et Alternative) dans les réglages. Le receleur paie 4 000 000 $ (40 % du catalogue).

À savoir : un hélicoptère se **trouve aussi dans le butin** (aide officielle).`,
  },
];
