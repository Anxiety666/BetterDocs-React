import type { Ed } from './types';
import { V } from './versions';

/** Guides d'entrée dans le jeu : première heure, premier jour, premiers revenus, jouer seul ou en groupe. */
export const GUIDES_DEBUT: Ed[] = [
  {
    slug: 'guide-premiere-heure',
    kind: 'GUIDE',
    category: 'debutant',
    nameEn: 'Beginner guide: your first hour',
    nameFr: 'Débuter : votre première heure',
    summary:
      'Du sortir de prison au premier argent en banque : quoi faire dans l’ordre, quoi emporter, quelles erreurs éviter. Objectif de l’heure : un solde en banque et une carte mentale de la ville, pas un gros butin.',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['premiers pas', 'tutoriel', 'commencer', 'débutant', 'first hour', 'beginner guide', 'starter'],
    tags: ['débutant', 'première heure', 'parcours'],
    src: [
      [
        'kefir-aide',
        'Articles « What should I do after the intro quests? », « How do I pull off heists in Looty Bay? », « How do I sell my loot? ».',
      ],
      ['robrunbase', 'Guide « Getting started : your first hour » (données du 25/11/2026).'],
      ['robrun-run', 'Parcours « first hour » de 60 minutes ; la mise en forme en minutes est la leur, pas celle du jeu.'],
    ],
    rel: [
      'guide-braquage-petit-commerce',
      'guide-blanchiment-banque',
      'guide-vendre-receleur',
      'guide-premiere-base',
      'meca-mort-et-pertes',
      'guide-premier-jour',
    ],
    body: `## En bref
Vous sortez de prison sans argent ni logement : seul le motel de Lenny vous accueille. Il garde votre argent liquide mais **ne stocke pas d’objets** : tant que vous n’avez pas de terrain, ce que vous volez n’a aucun endroit où rester.

## Le parcours, dans l’ordre
1. Terminez les missions d’introduction : elles vous font visiter Looty Bay et expliquent ce que l’on perd en mourant ou en se faisant arrêter.
2. Louez un véhicule gratuit à un terminal de stationnement (une voiture de location ne peut pas être améliorée).
3. Entrez en ville en **civil, sans masque** : repérez caméras, personnel, sorties, commissariat et receleur le plus proche.
4. Choisissez **une seule petite cible**, mettez le masque à l’abri des regards, neutralisez l’alarme ou tenez le personnel en joue.
5. Prenez ce qui vaut cher et occupe peu de place : un sac, un commerce.
6. Quittez la ville : le statut de criminel disparaît en franchissant la zone de sortie d’un pont.
7. Vendez chez le receleur et **ramassez l’argent sur le comptoir tout de suite**.
8. Dès que vous avez de l’argent, ouvrez un compte bancaire (uniquement possible en civil).

## À emporter
- Un pistolet bon marché (les armes de départ sont plus faciles à trouver depuis le 04/11/2026).
- Des crochets de serrure : ouvrir sans casser évite de déclencher l’alarme.
- Rien que vous ne puissiez pas perdre : ce n’est pas l’heure du bon gilet.
- Un sac vide : la place est la vraie ressource rare.

## Erreurs fréquentes
- Enchaîner un deuxième braquage parce que le premier s’est bien passé (la notoriété monte, la police aussi).
- Mettre le masque en pleine rue.
- Briser une vitrine à côté d’une alarme.
- Tirer sur un civil : cela vous désigne à toute la carte.
- Laisser l’argent du receleur sur le comptoir.

## Test de fin d’heure
Si vous avez plus d’argent en banque que de matériel dans le sac, vous avez bien joué.`,
  },
  {
    slug: 'guide-premiers-pas-evasion-lenny',
    kind: 'GUIDE',
    category: 'debutant',
    nameEn: 'First steps: prison break, Lenny and the debt',
    nameFr: 'Premiers pas : évasion, Lenny et dette',
    summary:
      'Le tutoriel commence par une évasion de prison ; Lenny, au motel, répond à vos questions, garde votre argent et vous réclame une dette. Voici ce que cela change pour votre personnage.',
    difficulty: 'BEGINNER',
    reliability: 'TO_CONFIRM',
    gameVersion: V.jeu,
    synonyms: ['création de personnage', 'personnage', 'tatoueur', 'motel', 'dette de Lenny', 'character creation', 'tutorial'],
    tags: ['débutant', 'Lenny', 'tutoriel'],
    src: [
      [
        'robrun-city',
        'Page « Lenny » : montant de la dette, bonus de 10 ans, lu dans le code du jeu (build du 01/12/2026). Source unique pour les chiffres de la dette.',
      ],
      ['kefir-aide', 'Pseudo, cosmétiques et progression du tutoriel conservés après un Wipe.'],
      ['steam-patchs-novembre', 'Filtre de grossièretés sur les noms de personnage (17/11/2026).'],
    ],
    rel: ['guide-premiere-heure', 'meca-wipe-raid-federal', 'meca-annees-de-peine'],
    body: `## Le début de partie
Le jeu s’ouvre sur une évasion : vous parlez au tatoueur, utilisez un point d’évasion puis arrivez au **motel de Lenny**. Votre pseudo, vos cosmétiques, votre avancement du tutoriel et vos réglages sont conservés d’un Wipe à l’autre (information officielle). Un filtre de grossièretés s’applique aux noms de personnage depuis le 17/11/2026.

## Lenny
Lenny sert de point de départ : il répond à 27 questions (argent, équipement, livraisons, bases…), blanchit votre argent contre une commission tant que vous n’avez pas de terrain, et propose le **troc** à la « porte suspecte » du motel. Le motel est une zone sans arme.

## La dette de départ
Selon une seule source (lecture du code du jeu), l’équipe qui vous fait évader réclame **1 000 000 $ en espèces**, d’un seul versement, à payer chez Lenny (l’argent compté est celui que vous portez, pas celui de la banque). Payer donne une tenue « New Chapter » (épique) et **+10 ans de peine** une seule fois. **À confirmer en jeu** : montant et récompenses n’ont pas été recoupés.

## Conseils
- Ne payez pas la dette dans la première heure : un compte en banque et un premier terrain comptent davantage.
- Lisez les réponses de Lenny une fois : elles résument toutes les bases du jeu.`,
  },
  {
    slug: 'guide-premier-jour',
    kind: 'GUIDE',
    category: 'debutant',
    nameEn: 'Your first day: a four-stage plan',
    nameFr: 'Votre premier jour : un plan en quatre étapes',
    summary:
      'Plan de lecture proposé par l’équipe, bâti à partir des guides consultés : argent propre, premier terrain, premiers revenus passifs, puis choix de métier. Ce n’est pas un parcours officiel.',
    difficulty: 'BEGINNER',
    reliability: 'TO_CONFIRM',
    gameVersion: V.mix,
    synonyms: ['première journée', 'jour 1', 'plan de départ', 'first day'],
    tags: ['débutant', 'plan', 'jour 1'],
    src: [
      ['robrunbase', 'Ordre « braquages ou police → compte → terrain » et prix des terrains.'],
      ['wikijp-guides', 'Premiers 100 000 $ : bâtiments sans outil, nombre de passages.'],
      ['steam-2026-11-04', 'Titres de terrain payés en documents, bénéfices des entreprises de base relevés.'],
    ],
    rel: ['guide-premiere-heure', 'guide-premiers-100k', 'guide-premiere-base', 'guide-gagner-argent', 'guide-cycle-semaine'],
    body: `**Ceci est une synthèse éditoriale**, pas un parcours du jeu : chaque étape renvoie à des guides sourcés.

## Étape 1 — de l’argent à l’abri (première heure)
Un ou deux petits braquages sans outil, vente chez le receleur, **compte en banque**. Voir « Débuter : votre première heure ».

## Étape 2 — un terrain
Louez une parcelle dans un lotissement qui a un propriétaire (titre de terrain de niveau 1, 100 000 $ au prix catalogue après déblocage à 50 000 $). Vous gagnez un point de réapparition, du stockage, un bureau de blanchiment et l’accès à la production.

## Étape 3 — un revenu qui tourne pendant que vous jouez
Comparez : cargaison, ferme, laboratoire, contrebande (établi à 20 000 $). Choisissez selon votre budget, pas selon la mode.

## Étape 4 — choisir un métier
Braqueur, convoyeur, producteur, policier ou chef de clan : le premier choix n’engage à rien, vous pouvez en changer.

## Rappel
Le serveur est effacé au bout de 7 jours (Raid fédéral). Ne construisez pas un palais le sixième jour.`,
  },
  {
    slug: 'guide-premiers-100k',
    kind: 'GUIDE',
    category: 'debutant',
    nameEn: 'Your first $100,000',
    nameFr: 'Vos 100 000 premiers dollars',
    summary:
      'Onze bâtiments se braquent sans outil ni clé et tiennent dans les poches. Les meilleurs (bijouteries) rapportent environ 5 760 à 13 320 $ par passage : 8 à 18 passages pour atteindre 100 000 $, le prix d’un titre de terrain de niveau 1.',
    difficulty: 'BEGINNER',
    reliability: 'OUTDATED',
    gameVersion: V.wiki,
    outdatedNote:
      'Les valeurs supposent la notoriété de départ du build 4055 (solo = niveau 4, +35 %). Le 10/12/2026 l’éditeur a modifié les bonus du solo (niveau 5 en mode Mixte) : les montants peuvent être plus élevés aujourd’hui.',
    synonyms: ['100k', 'premiers dollars', 'argent rapide', 'first 100k'],
    tags: ['débutant', 'bijouterie', 'sans outil'],
    src: [
      [
        'wikijp-guides',
        'Page « Your first $100,000 » : valeurs calculées par ce wiki à partir des données du jeu (non vérifiées par un autre site).',
      ],
      ['steam-2026-12-10', 'Changement des bonus solo postérieur aux données.'],
    ],
    rel: ['guide-braquage-petit-commerce', 'guide-jouer-solo', 'meca-notoriete'],
    data: {
      table: [
        { lieu: 'Bijouterie Ouest', gain: '5 760–13 320 $', passages: '8–18', distanceReceleur: '317 m' },
        { lieu: 'Bijouterie Est', gain: '5 760–13 320 $', passages: '8–18', distanceReceleur: '69 m' },
        { lieu: 'Café Ocean Breeze', gain: '2 813–9 225 $', passages: '11–36', distanceReceleur: '68 m' },
        { lieu: 'Café Rusty Burgers', gain: '2 408–8 415 $', passages: '12–42', distanceReceleur: '103 m' },
        { lieu: 'Supérette Est', gain: '1 913–5 625 $', passages: '18–53', distanceReceleur: '154 m' },
      ],
    },
    body: `## Principe
Onze bâtiments de Looty Bay se braquent **sans outil ni clé**, et tout tient sans sac (18 cases). Les valeurs ci-dessous supposent un joueur seul avec la notoriété de départ du build 4055 (+35 % sur les objets volés).

| Bâtiment | Gain par passage | Passages pour 100 000 $ | Distance au receleur |
| --- | --- | --- | --- |
| Bijouterie Ouest | 5 760 – 13 320 $ | 8 – 18 | 317 m |
| Bijouterie Est | 5 760 – 13 320 $ | 8 – 18 | 69 m |
| Café Ocean Breeze | 2 813 – 9 225 $ | 11 – 36 | 68 m |
| Café Rusty Burgers | 2 408 – 8 415 $ | 12 – 42 | 103 m |
| Supérette Est | 1 913 – 5 625 $ | 18 – 53 | 154 m |

## À savoir
- Un bâtiment se remplit de nouveau au plus tôt **3 minutes** après le message « Building resets in ».
- Une visite en ville dure **40 minutes** maximum.
- L’argent des ventes est de l’argent sale : il doit être blanchi pour arriver en banque.
- Les valeurs sont des **calculs du wiki** (objets au prix du receleur, argent liquide à sa valeur) ; le contenu des coffres et des conteneurs, décidé par le serveur, n’est pas compté.

## Attention
Le mode solo a été retouché par l’éditeur après ces données (voir la note de fiabilité).`,
  },
  {
    slug: 'guide-jouer-solo',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'Playing solo',
    nameFr: 'Jouer en solo',
    summary:
      'Le solo est jouable mais volontairement difficile : on évite les combats, on choisit des bâtiments dont l’alarme se coupe, on met l’argent à l’abri vite. Les bonus du solo ont changé le 10/12/2026.',
    difficulty: 'INTERMEDIATE',
    reliability: 'OUTDATED',
    gameVersion: V.dec10,
    outdatedNote:
      'Chiffres du wiki : solo = notoriété 4 au départ (build 4055). Le 10/12/2026, l’éditeur a ajouté un mode Solo temporaire (bonus désactivés, 3 policiers) et fait démarrer les solos au niveau 5 en mode Mixte (5 policiers). Vérifiez le mode choisi.',
    synonyms: ['seul', 'solo', 'jouer seul', 'sans équipe', 'solo play'],
    tags: ['solo', 'stratégie', 'notoriété'],
    src: [
      [
        'steam-2026-11-13',
        'Les solos commencent au niveau 4 avec des bonus de vente et de butin ; conseils officiels : repérer, cacher la voiture, couper les alarmes, intimider le personnel.',
      ],
      ['steam-2026-12-10', 'Nouveau mode Solo temporaire ; niveau 5 en mode Mixte ; 5 policiers ; seuil « Most Wanted » relevé.'],
      ['wikijp-guides', 'Liste des bâtiments adaptés au solo, valeurs de butin (build 4055).'],
    ],
    rel: ['guide-premiers-100k', 'guide-braquage-petit-commerce', 'meca-notoriete', 'meca-police-fonctionnement'],
    body: `## Ce que dit l’éditeur
Les solos réussissent des braquages : l’éditeur conseille de **repérer l’itinéraire**, **cacher sa voiture de fuite**, **couper les alarmes** ou **intimider les PNJ**. Les voitures criminelles sont plus maniables que les voitures de police, et des rampes dans la ville aident à semer une poursuite. Inutile d’engager un tir groupé contre plusieurs policiers.

## Ce que changent les mises à jour
- Jusqu’au build 4055 : solo = notoriété 4 au départ (+35 % objets, +15 % cargaison), duo = 2, trio = 1.
- Le **10/12/2026** : mode Solo temporaire (bonus désactivés, 3 policiers, interdit aux groupes) ; en mode Mixte, le solo démarre au niveau 5 et affronte 5 policiers ; seuil de « Most Wanted » relevé.

## Cibles adaptées (données du wiki, build 4055)
Bâtiments dont le tableau d’alarme coupe alarme et caméras : club (Strip Club), cottage « house9 », station-service, bijouteries, cafés, pharmacies, supérettes. Neuf bâtiments ont une alarme impossible à couper (banque, Grand Hôtel, commissariat, galerie d’art, magasins d’équipement et d’armes, magasin d’électronique Ouest) : mieux vaut les laisser aux groupes.

## Bonnes pratiques
- Un seul bâtiment par visite si l’argent est lourd.
- Verrouillez la fuite : voiture orientée vers la sortie, sac laissé dans le coffre (mais le coffre peut être crocheté).
- Blanchissez avant de repartir sur un autre coup.`,
  },
  {
    slug: 'guide-jouer-en-groupe',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'Playing in a party',
    nameFr: 'Jouer en groupe (équipe de 3)',
    summary:
      'Un groupe compte jusqu’à 3 joueurs (invitation par la touche P, valable 15 s). Entrer ensemble exige que tout le monde soit sur la carte globale. Plus le groupe est grand, plus la notoriété de départ est basse.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['équipe', 'party', 'groupe de 3', 'inviter', 'amis', 'coop', 'duo', 'trio'],
    tags: ['groupe', 'invitation', 'coop'],
    src: [
      ['steam-2026-11-13', 'Taille de groupe volontairement limitée à 3.'],
      ['kefir-aide', 'Article sur l’invitation d’un ami « sur un autre serveur » (passer par la prison).'],
      ['wikijp-guides', 'Délais d’invitation (15 s), prêt (15 s), entrée (10 s), tableau notoriété par taille de groupe (build 4055).'],
    ],
    rel: ['guide-changer-de-serveur', 'meca-notoriete', 'guide-jouer-solo'],
    body: `## Les règles
- **3 joueurs maximum** (voulu par l’éditeur : de gros groupes réduisaient les rencontres).
- Invitation : fenêtre de groupe (touche **P**) ou clic sur un pseudo dans le tchat ; elle expire au bout de **15 secondes**.
- Inviter, expulser et changer de chef ne fonctionnent que sur la **carte globale** ou dans un lotissement, pas pendant un braquage.
- Pour entrer en ville ensemble, tous doivent être sur la carte globale ; le chef choisit « entrer ensemble » (prêt : 15 s ; entrée : 10 s).
- En ville, tout le groupe a le **même rôle** : quand un membre propose de se masquer, les autres doivent accepter.

## Notoriété de départ (build 4055)
| Joueurs | Niveau de départ | Objets volés | Cargaison |
| --- | --- | --- | --- |
| 1 | 4 | +35 % | +15 % |
| 2 | 2 | +10 % | +5 % |
| 3 | 1 | +0 % | +0 % |

## Répartir les rôles
L’éditeur cite le découpage : **entrer**, **porter le butin**, **couvrir**. Un chauffeur qui garde la voiture évite le vol du coffre.

## Si un ami est « sur un autre serveur »
Ouvrez la carte globale, choisissez la prison, « Surrender to Feds », puis rejoignez le serveur de l’ami depuis la prison et renvoyez l’invitation (procédure du centre d’aide).`,
  },
  {
    slug: 'guide-changer-de-serveur',
    kind: 'GUIDE',
    category: 'serveur',
    nameEn: 'Changing server (state)',
    nameFr: 'Changer de serveur',
    summary:
      'On ne choisit son serveur qu’en prison. En cours de semaine : « Surrender to Feds » (tout ce que vous possédez est confisqué). Les serveurs « Vétérans » exigent 500 ans de peine ou 17,99 $ d’achats, plus TPM 2.0 et Secure Boot.',
    difficulty: 'INTERMEDIATE',
    reliability: 'OFFICIAL',
    gameVersion: V.dec4,
    synonyms: ['serveur', 'state', 'région', 'changer de région', 'prison break', 'serveurs vétérans', 'first-timers', 'seasoned'],
    tags: ['serveur', 'prison', 'vétérans'],
    src: [
      ['kefir-aide', 'Articles « Which Server should you choose… », « How to invite a friend… ».'],
      ['steam-anticheat', 'Serveurs à conditions d’accès (annonces du 23/11 et du 01/12/2026).'],
      ['wikijp-guides', 'Pas à pas détaillé, éléments perdus et conservés (build 4055).'],
    ],
    rel: ['meca-annees-de-peine', 'guide-jouer-en-groupe', 'meca-anticheat-serveurs'],
    body: `## Étapes
1. Aller en prison : un Wipe vous y envoie ; en cours de semaine, utilisez « Surrender to Feds » dans le menu latéral.
2. Utiliser l’un des deux points d’évasion pour ouvrir « Prison Break ».
3. Choisir « Closest State » ou un serveur dans la liste ; « Afficher seulement les serveurs avec des amis » aide à rejoindre un groupe.

La **région** (UE ou Amérique du Nord) se change dans Paramètres > Autres, et **seulement en prison**. Depuis le 17/11/2026, votre progression et les points du Battle Pass sont conservés quand vous changez de région.

## Ce que l’on perd
Quitter en cours de semaine confisque tout ce que vous possédez sur le serveur et vous sort du clan. Réclamez votre courrier avant de partir. Les années de peine, elles, sont conservées.

## Types de serveurs (officiel)
- **Premiers pas** : ouvert à tous.
- **Vétérans** : 500 ans de peine au moins, ou 17,99 $ d’achats cumulés, avec TPM 2.0 et Secure Boot activés.
- **Récidivistes** : annoncé, en développement.

## Heures d’ouverture
Au moins un nouveau serveur par jour et par région : 17 h UTC (UE) et 20 h heure de l’Est (Amérique du Nord, soit 01 h UTC le lendemain). D’autres s’ouvrent à la demande.`,
  },
];
