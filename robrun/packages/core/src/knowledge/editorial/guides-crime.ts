import type { Ed } from './types';
import { V } from './versions';

/** Braquages, clés, troc, vente du butin, fuite, police. */
export const GUIDES_CRIME: Ed[] = [
  {
    slug: 'guide-braquage-petit-commerce',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Robbing small shops',
    nameFr: 'Braquer un petit commerce',
    summary:
      'Quinze commerces d’un étage ont une caisse : crochetez-la (silencieux), coupez le tableau d’alarme, tenez le personnel en joue. Une caisse donne 3 prises de 300 à 1 200 $ ; avec les étagères, un commerce vaut 1 500 à 10 800 $.',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['braquage', 'magasin', 'supérette', 'bijouterie', 'caisse', 'robbery', 'heist', 'small shop', 'cash register'],
    tags: ['braquage', 'commerce', 'caisse', 'alarme'],
    src: [
      ['wikijp-guides', 'Page « Robbing small shops » : chiffres de la caisse, du tableau d’alarme, des caméras (build 4055).'],
      ['kefir-aide', 'Article « How do I pull off heists in Looty Bay? » : repérer sans masque, tenir le personnel en joue.'],
      [
        'robrun-city',
        'Astuces du jeu : le crochetage ne déclenche pas l’alarme, le verre brisé peut la déclencher, viser les employés les empêche d’appeler.',
      ],
      ['robrun-run', 'Même séquence : repérer, masquer à l’abri, caméras, crochet plutôt que verre, un seul butin.'],
    ],
    rel: ['guide-premiers-100k', 'guide-alarmes-cameras', 'guide-fuir-ville', 'lockpick', 'meca-notoriete'],
    body: `## Méthode
1. **Repérer sans masque** : caméras, personnel, sortie, receleur.
2. **Crochet de serrure** : il ouvre sans alarme (99 $ au portable de la base). Casser la caisse ou une vitrine peut déclencher l’alarme.
3. **Tableau d’alarme** (10 commerces sur 15) : l’ouvrir prend 5 s et arrête alarme et caméras ; un policier le répare en 5 s.
4. **Personnel** : il appelle la police s’il voit un criminel. Visez-le : il cesse. Tuer remplit plus vite la jauge de recherche.
5. **Caisse** : 3 s pour la déverrouiller, 0,75 s par prise ; 3 prises de 300 à 1 200 $.
6. Un commerce se remplit de nouveau au plus tôt après 3 minutes.

## Chiffres par commerce (build 4055)
| Commerce | Valeur | Tableau d’alarme | Caméras |
| --- | --- | --- | --- |
| Bijouterie Est/Ouest | 4 500 – 10 800 $ | oui | 4 |
| Café Ocean Breeze | 2 550 – 8 700 $ | oui | 0 |
| Café Rusty Burgers | 2 250 – 8 100 $ | oui | 1 |
| Pharmacie Est/Ouest | 2 100 – 6 000 $ | oui | 1 |
| Magasin d’équipement Est/Ouest | 1 950 – 5 700 $ | non | 1 |
| Supérette (pont, ouest) | 1 800 – 5 400 $ | oui | 1 |
| Supérette Est | 1 650 – 5 100 $ | oui | 0 |
| Armurerie Est/Ouest | 1 650 – 5 100 $ | non | 1 |
| Magasin d’électronique Est | 1 500 – 4 800 $ | oui | 2 |
| Magasin d’électronique Ouest | 1 500 – 4 800 $ | non | 1 |

Les valeurs additionnent la caisse et les étagères au prix du receleur (hors coffres). **Une caméra qui vous voit environ 3,8 s déclenche l’alarme** (estimation du wiki d’après le remplissage de la jauge).`,
  },
  {
    slug: 'guide-alarmes-cameras',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Alarms, cameras and staff',
    nameFr: 'Alarmes, caméras et personnel',
    summary:
      'Une alarme dure 60 s et sonne 10 s après son déclenchement ; une caméra vous voit en ~3,75 s. Couper le tableau électrique, crocheter plutôt que casser et viser les employés réduisent presque tous les risques.',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['alarme', 'caméra', 'tableau électrique', 'boîtier', 'employé', 'alarm', 'camera', 'fuse box', 'panel'],
    tags: ['alarme', 'caméra', 'discrétion'],
    src: [
      ['robrun-city', 'Astuces du jeu : tableau électrique, caméras, crochetage, verre brisé, employés.'],
      ['wikijp-guides', 'Durées : alarme 60 s, caméras ~3,75–3,8 s (estimations tirées de la jauge), 9 bâtiments sans tableau.'],
      ['robrun-run', 'Une alarme est un compte à rebours, pas un échec : prenez ce qui est à portée et partez.'],
    ],
    rel: ['guide-braquage-petit-commerce', 'guide-fuir-ville', 'astuce-casser-camera'],
    body: `## Les trois sources de détection
- **Personnel et résidents** : ils appellent la police dès qu’ils voient un criminel.
- **Caméras** : environ 3,75 à 3,8 s dans leur champ avant l’alarme (estimation).
- **Actions bruyantes** : casser une vitrine ou une serrure peut déclencher l’alarme ; **crocheter ne la déclenche pas**.

## Les parades
- Tableau électrique (extérieur ou intérieur) : coupe alarme et caméras de nombreux bâtiments. Neuf bâtiments nommés n’en ont pas.
- Casser les caméras avant qu’elles vous voient (bruyant).
- Viser les employés ou les neutraliser tout de suite.
- Les plans d’étage montrent le champ des caméras (rose) et du personnel (bleu).

## Si l’alarme sonne
Elle dure 60 s : prenez ce qui est à portée et partez. Terminer un coffre lent pendant que la police arrive est le piège classique.`,
  },
  {
    slug: 'guide-braquages-majeurs',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Grand heists: bank vault, armory, art gallery, show car',
    nameFr: 'Les grands braquages : coffre de la banque, armurerie, galerie d’art, voiture d’exposition',
    summary:
      'Quatre cibles fixes demandent chacune un outil obtenu par troc (foret, carte d’identité, découpe-verre, brouilleur). Le braquage de l’exposition automobile est actuellement impossible (le brouilleur n’a pas de source connue).',
    difficulty: 'EXPERT',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'grand braquage',
      'banque',
      'coffre-fort',
      'galerie',
      'armurerie du commissariat',
      'Grand Hôtel',
      'vault',
      'armory',
      'museum',
      'show car',
    ],
    tags: ['braquage', 'troc', 'banque', 'galerie'],
    src: [
      ['robrunbase', 'Guide « heists » : quatre grands braquages, un indisponible (données du 25/11/2026).'],
      ['wikijp-guides', 'Tableau des outils, du sac nécessaire et du nombre de joueurs (build 4055).'],
      ['robrun-city', 'Astuces du jeu : la ville entière est prévenue pour la banque et pour l’exposition.'],
      ['steam-2026-11-04', 'Le temps pour ouvrir l’œuf Fabergé a baissé, le nombre de tablettes pour le découpe-verre a augmenté.'],
    ],
    rel: ['guide-troc-lenny', 'guide-cles-et-cartes', 'guide-outils-piratage', 'big-egg-53', 'gold-bar', 'guide-fuir-ville'],
    body: `## Vue d’ensemble
| Cible | Outil obtenu par troc | Remarque |
| --- | --- | --- |
| Coffre de la banque | Foret (Drill) + carte d’identité de la banque | Le foret ne se pose qu’avec **12 joueurs ou plus** dans la salle (wiki) ; toute la ville est alertée |
| Armurerie du commissariat | Carte d’identité du commissariat (20 preuves) | Armes puissantes (100 % de chance) ; ville alertée à l’ouverture |
| Galerie d’art | Découpe-verre (3 tablettes de code remplies) | Contient l’œuf BIG EGG #53 (550 000 $) ; l’outil est consommé |
| Exposition automobile (Grand Hôtel) | Brouilleur | **Impossible** aujourd’hui : aucune source connue du brouilleur |

## Quel braquage d’abord ?
D’après RobRun Base : l’armurerie (une carte contre 20 preuves) est une bonne entrée ; la galerie ne demande qu’un outil ; la banque en demande deux et un foret coûteux ; l’exposition est à éviter. À confirmer en jeu : le nombre de joueurs requis pour le foret n’apparaît que sur un seul wiki.

## Place dans le sac (wiki)
Banque : 40 à 55 cases (même le plus grand sac ne suffit pas : partagez ou utilisez le coffre de voiture). Commissariat : 21 à 24 cases (sac de sport peu commun). Grand Hôtel : 6 à 9. Galerie : 13 à 14.`,
  },
  {
    slug: 'guide-cles-et-cartes',
    kind: 'GUIDE',
    category: 'cles',
    nameEn: 'Keys, keycards and ID cards',
    nameFr: 'Clés, cartes d’accès et cartes d’identité',
    summary:
      '33 clés ouvrent chacune un seul lieu (19 portes, 14 coffres) ; seuls les criminels masqués s’en servent. Presque toutes sortent de conteneurs (inférence) ; seules les 2 cartes d’identité s’obtiennent par troc. Le receleur ne paie que 10 % du prix catalogue.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'clé',
      'clef',
      'carte',
      'badge',
      'carte d’accès',
      'carte magnétique',
      'keycard',
      'room key',
      'safe key',
      'ID card',
      'master key',
    ],
    tags: ['clés', 'portes', 'coffres', 'cartes'],
    src: [
      ['wikijp-guides', 'Page « Keys and locks » : 33 clés, ouvertures, valeurs, provenance (build 4055).'],
      ['metaforge', 'Catalogue : 34 entrées de type « Key » = les 33 clés + la clé du yacht, qui n’ouvre rien (recoupement du décompte).'],
      ['robrunbase', 'Les deux cartes d’identité obtenues par troc, clé du yacht à 2 000 000 $.'],
      ['steam-2026-11-13', 'L’éditeur laisse volontairement découvrir à quoi servent les trouvailles (clé → coffre).'],
    ],
    rel: ['guide-troc-lenny', 'guide-braquages-majeurs', 'yacht-key', 'master-key', 'lockpick'],
    body: `## Cinq façons de passer une serrure
- **Casser** : déclenche l’alarme là où il y en a une.
- **Utiliser la clé** : réservé au criminel masqué.
- **Crocheter** : silencieux, sans alarme (99 $ au portable de la base).
- **Foret de coffre (Mini Drill)** : pour les coffres sans clé (60 à 120 s après la pose ; un policier le confisque en 4 s) ; **les coffres à clé ne se forent pas**.
- **Clé maîtresse** (Master Key) : coffres et rangements de joueurs, pas les voitures.

## Le catalogue
13 clés de pièce, 4 cartes d’accès, 2 cartes d’identité, 14 clés de coffre. Chaque clé n’ouvre qu’un seul endroit ; le nom du bâtiment figure entre parenthèses. La plus chère : la carte d’identité de la banque (82 000 $ au catalogue).

## Où les trouver
Seules les **cartes d’identité** ont une recette : 1 jeu de clés de coffre de dépôt remplies = carte de la banque ; 20 preuves = carte du commissariat. Les 31 autres ne sont ni vendues ni échangeables : elles proviennent vraisemblablement de conteneurs et de coffres (le wiki le signale comme une inférence).

## Ne les revendez pas à la légère
Le receleur ne paie que 10 % du prix catalogue. La **clé du yacht** ne sert à rien en jeu mais se vend 2 000 000 $.`,
  },
  {
    slug: 'guide-troc-lenny',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Barters at Lenny’s Suspicious Door',
    nameFr: 'Le troc de Lenny (porte suspecte)',
    summary:
      'Onze recettes échangent des objets (parfois « remplis ») contre des outils, cartes, décodeurs, fusibles, grades de police ou une voiture. Avant de vendre un objet, ouvrez sa fiche : s’il sert dans une recette, gardez-le.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V.base,
    outdatedNote:
      'Les recettes évoluent : le droit d’expulsion a été retiré temporairement du troc le 17/11/2026 ; le coût du découpe-verre a augmenté le 04/11/2026.',
    synonyms: ['troc', 'échange', 'barter', 'recette', 'porte suspecte', 'suspicious door'],
    tags: ['troc', 'recettes', 'Lenny'],
    src: [
      ['robrunbase', 'Guide « barters » : 11 recettes du 25/11/2026.'],
      ['wikijp-guides', 'Pages Decoder, Keys, Hacking : mêmes recettes pour les outils.'],
      ['steam-patchs-novembre', 'Droit d’expulsion retiré du troc temporairement (17/11/2026).'],
      [
        'gamerblurb-troc',
        'Mêmes recettes (foret, découpe-verre, cartes, décodeurs, fusible, grades) ; la Soltempra figurait dans d’anciennes données et a été retirée le 04/11.',
      ],
    ],
    rel: ['guide-braquages-majeurs', 'guide-decodeurs', 'guide-outils-piratage', 'guide-cles-et-cartes', 'guide-grand-hotel-voiture-expo'],
    body: `## Principe
Une recette échange des objets contre un autre, parfois avec de l’argent en plus. Un objet **rempli** (« full ») est un outil dont la jauge est pleine (caméra d’action, clé USB, tablette). Le troc se fait au motel de Lenny.

## Pour les braquages
- **Foret** : 1 caméra d’action remplie + 2 clés USB remplies + 50 000 $.
- **Découpe-verre** : 3 tablettes de code remplies (consommé à l’usage).
- **Carte d’identité du commissariat** : 20 preuves.
- **Carte d’identité de la banque** : 1 jeu de clés de coffre de dépôt remplies.

## Pour la base
- **Décodeur violet** : 3 décodeurs verts + 10 000 $, ou 1 caméra d’action violette remplie.
- **Fusible doré** : 1 fusible violet + 250 000 $.
- **Droit d’expulsion** : 50 décodeurs (retiré temporairement du troc).

## Police
- Grade de lieutenant : 15 badges de sergent. Grade de capitaine : 5 badges de lieutenant.

## Luxe
- **Buletti Soltempra** : 75 lingots d’or dans d’anciennes données ; un second guide indique que ce troc a été retiré le 04/11/2026 (voir la fiche du Grand Hôtel pour la méthode actuelle décrite).

À confirmer : les recettes concordent entre deux guides de fans (même famille de données, aucun test en jeu) ; revérifiez-les dans le jeu après chaque correctif.`,
  },
  {
    slug: 'guide-vendre-receleur',
    kind: 'GUIDE',
    category: 'argent',
    nameEn: 'Selling to the fence',
    nameFr: 'Vendre son butin au receleur',
    summary:
      'Vendez au camion marqué d’un « $ » ou, avec un terrain, au centre de vente. Prenez l’argent sur le comptoir immédiatement. Le receleur paie jusqu’à +50 % au niveau de notoriété 5 ; ne vendez pas ce qui sert à une collection ou à un troc.',
    difficulty: 'BEGINNER',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['receleur', 'fence', 'vendre', 'vente', 'revendre', 'camion', 'centre de vente', 'sales center'],
    tags: ['vente', 'receleur', 'notoriété'],
    src: [
      [
        'kefir-aide',
        'Article « How do I sell my loot? » : camion « $ » ou centre de vente, argent à ramasser tout de suite ; « What is the Notoriety level? ».',
      ],
      ['robrunbase', 'Guide « fence » : multiplicateurs par niveau et prix par rareté.'],
      ['wikijp-guides', 'Notoriété et solde par taille de groupe.'],
    ],
    rel: ['meca-notoriete', 'guide-collections', 'guide-troc-lenny', 'guide-blanchiment-banque'],
    body: `## Où vendre
Repérez le **camion marqué « $ »** sur la carte de Looty Bay. Avec un terrain loué, un receleur existe aussi au centre de vente.

## Argent sur le comptoir
Après la vente, l’argent attend sur le comptoir : **ramassez-le tout de suite**, sinon un joueur peut le voler ou un policier le confisquer.

## Multiplicateurs de notoriété (objets volés)
| Niveau | Multiplicateur | Exemple : Portable EW System |
| --- | --- | --- |
| 1 | ×1,00 | 204 260 $ |
| 2 | ×1,10 | 224 686 $ |
| 3 | ×1,20 | 245 112 $ |
| 4 | ×1,35 | 275 751 $ |
| 5 | ×1,50 | 306 390 $ |

De 3 à 5, vous gagnez 30 % de plus : si vous allez monter de niveau, gardez les objets les plus chers.

## Avant de vendre
- La fiche d’un objet indique s’il sert à une collection ou à une recette de troc.
- La cargaison (caisses) est livrée au contrebandier, pas au receleur.
- Les prix peuvent changer à chaque correctif (jeu en accès anticipé).`,
  },
  {
    slug: 'guide-outils-piratage',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'USB hacking tool, code tablet and jammer',
    nameFr: 'Clé USB de piratage, tablette de code et brouilleur',
    summary:
      'La clé USB (50 000 $ vide) se remplit en piratant des ordinateurs (5 points) et se revend 200 000 $ pleine ; la tablette (20 000 $ vide) se remplit en crochetant des coffres (4 points) et se revend 75 000 $. Le brouilleur n’a aucune source connue.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.wiki,
    synonyms: ['USB', 'clé USB', 'tablette', 'brouilleur', 'jammer', 'piratage', 'hacking', 'code tablet'],
    tags: ['outils', 'piratage', 'troc'],
    src: [
      ['wikijp-guides', 'Page « USB Hacking Tool, Code Tablet and Jammer » : remplissage, prix, ordinateurs par bâtiment (build 4055).'],
      ['metaforge', 'Prix d’achat et de revente identiques pour la clé USB et la tablette (recoupement réussi).'],
      ['robrunbase', 'Le brouilleur ne s’obtient ni en butin ni par troc.'],
    ],
    rel: ['guide-braquages-majeurs', 'guide-troc-lenny', 'usb-hacking-tool-1', 'code-tablet-1'],
    body: `| Outil | Se remplit en… | Plein à | Prix vide | Plein se revend | Plein s’échange contre |
| --- | --- | --- | --- | --- | --- |
| Clé USB | piratant des ordinateurs de pièces fermées (3 s, +1 à +2) | 5 | 50 000 $ | 200 000 $ | foret (avec caméra remplie, 50 000 $) |
| Tablette de code | crochetant des coffres (+1 chacun) | 4 | 20 000 $ | 75 000 $ | découpe-verre (3 pleines) |

17 ordinateurs existent à Looty Bay pour 22 points en tout : une clé en demande 5. Les coffres qui remplissent la tablette comprennent les coffres muraux, de commerces, du casino, de la banque et le DAB de l’évènement.

## Le brouilleur
Placé sur la console de l’exposition du Grand Hôtel (3 s, alerte toute la ville ; la voiture est prenable 45 s plus tard). **Aucune boutique, recette ou butin ne le donne dans les données actuelles.**`,
  },
  {
    slug: 'guide-distributeurs-tuyau',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'ATM tip-off event',
    nameFr: 'Distributeurs : l’évènement « tuyau »',
    summary:
      'Un distributeur ordinaire ne se braque pas. Pendant l’évènement « Tip-off », un hacker signale un DAB qui va recevoir une grosse liasse : le premier criminel qui l’ouvre (7 s, ni clé ni foret) la prend. 13 DAB peuvent être tirés au sort.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['DAB', 'distributeur', 'ATM', 'tip-off', 'évènement', 'event'],
    tags: ['évènement', 'ATM'],
    src: [
      ['wikijp-guides', 'Page « Robbing ATMs » : 13 DAB, 7 s, aucune alarme (build 4055). Montant d’argent inconnu.'],
      ['robrunbase', 'Évènement « ATM tip-off » : le premier arrivé gagne.'],
    ],
    rel: ['guide-braquages-majeurs', 'astuce-evenements-ville'],
    body: `## Fonctionnement
- Message : « Un hacker a signalé un DAB où une grosse liasse va bientôt apparaître ». Le DAB est marqué sur la carte mais **ne peut pas être ouvert avant le début de l’évènement**.
- Seuls les **criminels** participent ; le premier qui l’ouvre gagne.
- Ouverture : 7 s, aucune clé ni foret requis, pas d’alarme. Ouvrir donne aussi +1 sur une caméra d’action et une tablette de code.

## À préparer
Une voiture proche, un sac vide, un itinéraire de fuite. Ni la fréquence, ni le nombre de DAB tirés, ni le montant ne figurent dans les données.`,
  },
  {
    slug: 'guide-fuir-ville',
    kind: 'GUIDE',
    category: 'braquage',
    nameEn: 'Getting away with it',
    nameFr: 'S’échapper de la ville',
    summary:
      'La visite en ville dure 40 minutes. Quitter la ville efface le statut de criminel : garez-vous face à la sortie. Se rendre à la police coûte le sac mais pas l’équipement porté ; un pot-de-vin de 10 000 à 200 000 $ permet de tout garder si le policier accepte.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: [
      'fuite',
      'fuir',
      'sortie',
      'pont',
      'poursuite',
      'semer la police',
      'se rendre',
      'pot-de-vin',
      'escape',
      'bribe',
      'surrender',
    ],
    tags: ['fuite', 'police', 'pot-de-vin'],
    src: [
      ['kefir-aide', 'Articles « Why surrender to the cops? », « Why pay a bribe? », « How do I pull off heists… ».'],
      ['wikijp-guides', 'Page « Getting away with it » : durées, nombre de policiers, plots routiers (build 4055).'],
      ['robrun-run', 'Fuite : quitter la ville, couper la ligne de vue, se rendre ; ne pas mener la poursuite jusqu’à sa base.'],
    ],
    rel: ['meca-mort-et-pertes', 'meca-police-fonctionnement', 'guide-alarmes-cameras'],
    body: `## Combien de policiers ?
Jusqu’à 4 en salle solo et 6 en salle de groupe (build 4055 ; relevé le 10/12/2026 en mode Mixte : 5). Leur équipement gratuit s’améliore avec l’âge du serveur : pistolet au départ, meilleur matériel à partir de 30 puis 90 minutes.

## Se faire attraper
- **Se rendre** : vous perdez le contenu du sac, mais gardez l’équipement porté. Vous ne pouvez pas vous rendre de nouveau avant 10 s.
- **Pot-de-vin** : par paliers de 10 000 $, jusqu’à 200 000 $, payé depuis la banque ; si le policier accepte, vous gardez tout.
- **Mourir** : vous lâchez ce que vous portez et votre équipement s’abîme ; quitter le jeu en criminel compte comme mourir.
- Menotter prend 2,5 s, une arrestation forcée 7 s, interrompre une arrestation 3,5 s (un équipier peut intervenir). Les policiers infligent ×0,2 de dégâts à un criminel assommé : ils viennent arrêter.

## Sortir
Vous restez 40 minutes en ville par visite (compte à rebours sur les 5 dernières). La ligne de sortie figure sur la carte (l’autoroute la franchit aux deux bouts). Six plots routiers peuvent barrer une route, puis sont inutilisables 120 s. Une radio de police (10 000 $ au portable, district niveau 2) montre les patrouilles proches.

## Ne pas
Tirer sur des civils (jauge de recherche, position visible), ni mener la poursuite jusqu’à sa base.`,
  },
  {
    slug: 'guide-devenir-policier',
    kind: 'GUIDE',
    category: 'police',
    nameEn: 'Becoming a police officer and earning as one',
    nameFr: 'Devenir policier et gagner de l’argent',
    summary:
      'Inscrivez-vous au commissariat quand une place est libre : équipement et véhicule fournis. On gagne une part des biens confisqués, des arrestations et des pots-de-vin. Arrêter un criminel recherché rapporte 15 000 $ + 30 % de la valeur de son équipement.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.mix,
    synonyms: ['policier', 'flic', 'cop', 'police', 'police officer', 'badge', 'grade', 'salaire', 'arrestation'],
    tags: ['police', 'salaire', 'badge'],
    src: [
      ['kefir-aide', 'Article « How do I become a cop? » : places limitées, matériel de départ, appels de renfort.'],
      ['steam-2026-11-13', 'Policiers : risque faible, gains plus faibles ; sirène et ordre de reddition = primes.'],
      ['wikijp-guides', 'Calculateur de récompenses : base et part par action (build 4055).'],
      ['robrun-run', 'Trois sources de revenus et rééquilibrage du 04/11/2026.'],
    ],
    rel: ['meca-police-fonctionnement', 'guide-fuir-ville', 'sergeants-badge'],
    body: `## Accès
Changez de rôle devant le commissariat (île du milieu) quand une place est libre. Matériel et véhicule sont fournis ; les meilleurs équipements demandent un badge. Quand les effectifs manquent, un appel de renfort donne un meilleur équipement et un bonus temporaire.

## Rémunération (build 4055)
| Action | Base | Part du butin / de l’équipement |
| --- | --- | --- |
| Arrêter un criminel recherché | 15 000 $ | + 30 % |
| Arrêter un criminel | 9 000 $ | + 25 % |
| Tuer un criminel recherché | 5 000 $ | + 5 % |
| Tuer un criminel | 2 000 $ | + 4 % |
| Confisquer du butin | 4 000 $ | + 20 % |

Primes : ordre de reddition (+20 % sur l’arrestation, 20 s), sirène (+20 %, 20 s), réponse à un appel de renfort (+25 %, 15 min), VIP (+15 %). Le jeu ne dit pas comment elles se cumulent : le wiki les additionne (**estimation**). Le salaire s’accumule jusqu’à 1 000 000 $.

## Risques
Réapparition : 15, 25, 40 puis 60 s (plus long à chaque mort consécutive), 20 s d’immunité. Frapper des civils ou des collègues accumule des points de faute : à 20, vous êtes retenu 90 s.

## Évolutions
Depuis le 04/11/2026, les badges s’achètent (selon votre district) ; salaires et badges gagnés en butin ont été fortement réduits.`,
  },
];
