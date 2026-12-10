import type { Ed } from './types';

/**
 * Phase 12.4 — recherche complémentaire. Une seule page nouvelle a pu être LUE (un guide de joueur sur Steam) : les autres sites
 * trouvés par la recherche (guides en anglais, russe, japonais, français) sont bloqués par le réseau de l'application et n'ont donc PAS
 * été lus ; rien n'en est repris. Les fiches ci-dessous sont étiquetées « à confirmer » : une seule source, valeur liée à la version.
 */
export const RECHERCHE_12_4: Ed[] = [
  {
    slug: 'meca-limite-policiers-ville',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Police officers cap per city (unconfirmed)',
    nameFr: 'Nombre maximal de policiers par ville (à confirmer)',
    summary:
      'Un guide de joueur indique une limite actuelle de 4 policiers par ville ; les policiers réapparaissent, ont une meilleure voiture et un meilleur équipement mais des récompenses plus faibles. Valeur liée à la version du jeu, non confirmée par l’éditeur.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: 'guide de joueur, novembre 2026 (valeur dite « actuelle »)',
    synonyms: ['limite policiers', 'nombre de policiers', 'police cap', 'max police'],
    tags: ['police', 'limite'],
    src: [
      [
        'steam-guide-debutant',
        'Section « Police » : limite actuelle de 4 policiers maximum par ville, formulée comme valeur de la version courante.',
      ],
    ],
    rel: ['meca-police-fonctionnement', 'guide-devenir-policier'],
    body: `- **Ce que dit la source** : « presque toujours plus de policiers que de criminels » ; les policiers réapparaissent et ont meilleure voiture et équipement, mais des récompenses plus faibles ; limite actuelle de **4 policiers par ville**.
- **Pourquoi à confirmer** : une seule source, aucune mention dans le centre d'aide officiel ni dans les annonces ; ces plafonds changent d'une mise à jour à l'autre.
- **Conséquence pratique** : ne comptez pas sur ce chiffre pour planifier un braquage ; observez la ville avant de masquer.`,
  },
  {
    slug: 'meca-banque-foreuse-et-contradictions',
    kind: 'MECHANIC',
    category: 'braquage',
    nameEn: 'Bank heist: drill, vault card and what guides disagree on (unconfirmed)',
    nameFr: 'Braquage de la banque : foreuse, carte du coffre et désaccords entre guides (à confirmer)',
    summary:
      'Deux guides de fans décrivent la préparation de la banque mais ne donnent pas la même recette pour la foreuse ; l’un parle de 7 lingots d’or et environ 424 000 $, bien loin du maximum listé par la base de données. À vérifier en jeu avant de s’y engager.',
    difficulty: 'EXPERT',
    reliability: 'TO_CONFIRM',
    gameVersion: 'guides de novembre 2026, relus le 10/12/2026',
    synonyms: ['foreuse banque', 'drill banque', 'carte coffre banque', 'bank vault', 'mini foreuse', 'mini drill', 'lingots banque'],
    tags: ['banque', 'foreuse', 'contradictions'],
    src: [
      [
        'gamerblurb-banque',
        'Foreuse « légendaire » : 1 caméra d’action remplie + 2 clés USB remplies + 50 000 $ ; la mini foreuse ne remplace pas la foreuse.',
      ],
      [
        'gamingdeputy-banque',
        'Foreuse : 1 clé USB remplie (5 points) ; carte du coffre : clés de coffre de dépôt remplies (60 points) ; 120 s par coffre à la mini foreuse ; 7 lingots d’or et 60 000 $ en liquide.',
      ],
    ],
    rel: ['guide-braquages-majeurs', 'guide-troc-lenny', 'guide-outils-piratage', 'braquage-looty-bay-bank', 'gold-bar'],
    body: `## Ce que les deux guides disent
- **Foreuse** : un guide donne la recette 1 caméra d'action remplie + 2 clés USB remplies + 50 000 $ (c'est aussi celle de la fiche de troc de l'encyclopédie) ; l'autre n'exige qu'**une** clé USB remplie (5 points de piratage). Les deux **se contredisent** : ne comptez sur aucune des deux sans l'avoir lue dans la fenêtre de troc du jeu.
- **Carte d'accès du coffre** : clés de coffre de dépôt remplies (60 points dans le second guide). Les deux objets s'échangent à la Porte suspecte du motel de Lenny.
- **Mini foreuse** : elle perce les coffres plus petits ; d'après le guide français, 120 secondes par coffre à la banque contre 60 secondes dans les hôtels et les commerces. Elle ne remplace pas la foreuse du coffre principal.
- **Alarme** : poser la foreuse prévient toute la ville ; la police arrive par vagues. Le guide français conseille un équipier par escalier.
- **Compte en banque** : 5 000 $ à l'ouverture, en civil et sans masque ; l'argent déposé est réinitialisé avec le serveur au raid fédéral d'après ce guide (il protège du vol, pas du Wipe).

## Combien rapporte le coffre ?
Le guide français compte **7 lingots d'or à 52 000 $ (364 000 $) plus 60 000 $** de liquide, soit environ 424 000 $ à la valeur de base ; le prix payé dépend de la notoriété. La base de données affiche un butin potentiel maximal très supérieur : l'écart n'est pas expliqué (cases du coffre, nombre de lingots, version). Ne retenez aucun des deux chiffres comme une promesse.

## Pourquoi à confirmer
Chaque guide est une source unique, non officielle, liée à un correctif de novembre ; aucune page de l'éditeur ne publie ces recettes ni ces gains.`,
  },
  {
    slug: 'guide-glass-cutter-oeuf-galerie',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Art Gallery egg: Glass Cutter path and costs (unconfirmed)',
    nameFr: 'Œuf de la galerie d’art : chemin du découpe-verre et coûts (à confirmer)',
    summary:
      'Un guide de fans détaille la voie complète vers l’œuf de la galerie : recherche, tablettes de code, remplissage par les coffres, troc au motel, découpe d’environ 30 secondes qui alerte la ville. Coût minimal annoncé : 90 000 $ hors parcelle de niveau 2.',
    difficulty: 'EXPERT',
    reliability: 'TO_CONFIRM',
    gameVersion: 'guide de décembre 2026, relu le 10/12/2026',
    synonyms: ['glass cutter', 'découpe-verre', 'oeuf galerie', 'big egg', 'tablettes de code', 'code tablets', 'galerie d art'],
    tags: ['galerie', 'oeuf', 'troc'],
    src: [
      [
        'gamesfuze-oeuf',
        'Étapes, coûts (recherche 25 000 $, caméra d’action 5 000 $, tablettes 20 000 $ pièce), 4 points par tablette, découpe ≈ 30 s, vente 550 000 $ à notoriété 1.',
      ],
    ],
    rel: ['guide-braquages-majeurs', 'guide-troc-lenny', 'big-egg-53', 'code-tablet-1'],
    body: `## Le chemin, d'après ce guide
1. **Débloquer les tablettes de code** dans l'arbre des livraisons (maintenir H) : 25 000 $ de recherche ; il faut avoir débloqué la caméra d'action (5 000 $) et disposer d'une parcelle de **niveau 2**.
2. **Acheter 3 tablettes** (20 000 $ pièce) chez Lenny ou à l'ordinateur de commerce de niveau II.
3. **Les remplir** : chaque tablette demande **4 points**, gagnés en ouvrant des coffres de Looty Bay avec la tablette dans l'inventaire (clés ou mini foreuse) ; le gain exact par coffre n'est pas connu.
4. **Troquer 3 tablettes remplies** contre le découpe-verre à la Porte suspecte du motel de Lenny.
5. **À la galerie** (Palmside, au sud de la ville), en criminel (maintenir F), poser l'outil sur la vitrine : la découpe dure environ **30 secondes**, prévient toute la ville, et la police peut confisquer l'outil pendant ce temps. L'outil est **consommé**.
6. L'œuf occupe 2×2 cases et se vend 550 000 $ à notoriété 1 d'après le guide (cohérent avec la fiche de l'objet).

## Coût minimal annoncé
Environ 90 000 $ (recherche + caméra + tablettes), sans compter la parcelle de niveau 2.

## Pourquoi à confirmer
Une seule source non officielle, datée de décembre 2026 ; les coûts et les points de remplissage changent avec les correctifs.`,
  },
  {
    slug: 'guide-points-a-confirmer',
    kind: 'GUIDE',
    category: 'guides',
    nameEn: 'Open questions and contradictions between sources',
    nameFr: 'Points à confirmer et contradictions entre sources',
    summary:
      'Liste honnête de ce que les sources ne tranchent pas (ou se contredisent) : valeurs liées à un correctif, affirmations d’une seule source, pages non lues. À relire avant de bâtir une stratégie dessus.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: 'recherche du 10/12/2026',
    synonyms: ['contradictions', 'incertitudes', 'à vérifier', 'non confirmé', 'unconfirmed', 'open questions'],
    tags: ['fiabilité', 'contradictions'],
    src: [
      ['steam-guide-debutant', 'Ouverture d’un cargo vs vente ; compteurs de billets ; limite de policiers.'],
      ['kefir-aide', 'Aucun gain par cible publié par l’éditeur.'],
    ],
    rel: ['meca-limite-policiers-ville', 'meca-argent-sale-propre', 'meca-livraisons-arbre'],
    body: `## Valeurs liées à un correctif
- **Ouvrir un cargo ou le vendre ?** Le guide de joueur lu affirme que, depuis son dernier correctif, ouvrir le cargo à l'établi rapporte plus que le vendre au Smuggler. Aucune source officielle ne le confirme : mesurez sur votre propre session avant d'en faire une règle.
- **Compteurs de billets** : le même guide dit qu'ils accélèrent le bureau de blanchiment (qui continue hors ligne). Le gain exact n'est pas publié.
- **Policiers par ville** : 4 maximum d'après une seule source (voir la fiche dédiée).

## Ce qui n'est publié par personne
- Les **gains par cible** : l'éditeur ne publie aucune table ; tout chiffre de « butin potentiel » est le maximum listé par une base de données, jamais une promesse.
- Les **taux de drop** des conteneurs.

## Désaccords relevés dans les guides de la recherche du 10/12/2026
- **Recette de la foreuse de la banque** : caméra d'action + 2 clés USB + 50 000 $ (un guide) contre une seule clé USB remplie (un autre). Voir la fiche dédiée.
- **Gain du coffre de la banque** : environ 424 000 $ (7 lingots + liquide) d'après un guide, contre un butin potentiel maximal bien supérieur dans la base de données.
- **Argent déposé et Wipe** : l'argent blanchi est protégé du vol, mais plusieurs sources indiquent qu'il est réinitialisé avec le serveur ; ne le comptez pas comme une réserve durable.
- **Emplacement de la galerie d'art** : Parkside (un guide) contre Palmside, la partie la plus au sud de Looty Bay (un autre).
- **Voiture d'exposition du Grand Hôtel** : troc de 75 lingots d'or dans d'anciennes données, retiré le 4 novembre d'après un guide ; vol par brouilleur décrit par un seul guide.
- **Coût d'une parcelle de niveau 1** : titre de parcelle 50 000 $ de recherche + 100 000 $ (un guide) contre « documents au lieu d'argent » (un autre) ; les coûts ont été relevés le 5 novembre.
- **Œuf de la galerie** : décrit comme faisable avec un simple découpe-verre par un guide, classé parmi les cibles « de groupe » par un autre.
- **Colonie et clan** : un guide dit qu'un clan n'est pas nécessaire pour posséder une colonie, un autre insiste sur le poids du clan.
- **Combien rapporte le coffre de la banque** et **recette de la foreuse** : voir plus haut ; la nouvelle lecture n'a pas tranché.

## Sources non lues
Plusieurs guides trouvés par recherche n'ont pas pu être ouverts : leur contenu n'est PAS repris ici. Sur les 17 domaines autorisés le 10/12/2026, quinze sont lus ou en cours de lecture (dont une trentaine de pages supplémentaires lues dans une seconde passe). Restent illisibles : iggm.com (403, protection anti-robot), keengamer.com, overgear.com, u4gm.com (403), thegameswiki.com (429) ; la page d'actualités de boostroom.com ne rend aucun texte sans JavaScript ; gamerch.com, vgtimes.ru et playnews.gg n'ont fourni aucune page de ROB RUN par la recherche. Aucun contournement n'a été tenté. Une affirmation qui n'apparaît que dans un titre de résultat de recherche reste une piste, pas un fait.

## Avertissement sur le guide de joueur
Steam y affiche un message de retrait de la communauté et d'incompatibilité avec le jeu, et des commentaires évoquent des bannissements : ses conseils d'exploitation éventuels ne sont pas repris.`,
  },
];
