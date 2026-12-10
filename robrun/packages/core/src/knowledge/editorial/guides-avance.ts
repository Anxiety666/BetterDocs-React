import type { Ed } from './types';
import { V } from './versions';

/** Stratégies avancées : cycle d’une semaine, territoires, équipement, combat, assistance technique, règles. */
export const GUIDES_AVANCE: Ed[] = [
  {
    slug: 'guide-cycle-semaine',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'The seven-day cycle: what to do each day',
    nameFr: 'Le cycle de sept jours : que faire chaque jour',
    summary:
      'Chaque serveur dure sept jours puis subit le Raid fédéral. Une répartition proposée par un guide de fans : jours 1-2 terrain, 3-4 production, 5-6 politique, jour 7 liquidation. Les durées sont officielles, le découpage jour par jour est une recommandation.',
    difficulty: 'EXPERT',
    reliability: 'TO_CONFIRM',
    gameVersion: V.mix,
    outdatedNote: 'Le découpage « jour par jour » vient d’un guide de fans (robrun.run) ; seule la durée de sept jours est officielle.',
    synonyms: ['semaine', 'cycle', 'wipe', 'planning', 'jour 7', 'fin de semaine', 'weekly cycle', 'timeline'],
    tags: ['wipe', 'planning', 'semaine'],
    src: [
      ['kefir-aide', 'Article « What is the Federal Raid (Wipe)? » : sept jours.'],
      ['steam-2026-10-02', 'Durée de sept jours susceptible de changer ; effacement hebdomadaire expliqué.'],
      ['robrun-run', 'Découpage en quatre phases (non officiel) : terrain, production, politique, liquidation.'],
    ],
    rel: ['meca-wipe-raid-federal', 'guide-wipe-checklist', 'guide-taxes-pyramide', 'guide-premiere-base'],
    body: `## Ce qui est officiel
Chaque serveur est effacé **7 jours après son ouverture** (la durée pourrait évoluer, dit l’éditeur). Il n’existe pas d’heure de Wipe mondiale : « quand mon serveur s’est-il ouvert ? », puis ajoutez sept jours.

## Un découpage proposé (non officiel)
| Jours | Priorité | Pourquoi |
| --- | --- | --- |
| 1–2 | Terrain, premier bâtiment | Les terrains les moins chers partent en premier |
| 3–4 | Production : ferme, laboratoire, contrebande | Les bénéfices des entreprises de base ont augmenté le 04/11/2026 |
| 5–6 | Politique : clans, territoires, taxes | C’est là que se joue la pyramide |
| 7 | Liquidation | Dépenser, blanchir, convertir ; choisir le serveur suivant |

## Conseil
Arriver à la minute zéro d’un serveur neuf est un autre jeu que d’arriver au cinquième jour. Choisissez le prochain serveur avant la fin du vôtre.`,
  },
  {
    slug: 'guide-wipe-checklist',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'Pre-wipe checklist',
    nameFr: 'Liste de contrôle avant le Raid fédéral',
    summary:
      'À cocher avant la fin du cycle : argent liquide dépensé ou blanchi, objets utiles retirés de la base, courrier réclamé, serveur suivant choisi. Rappel : tout ce que vous possédez est converti en années de peine (1 an par 500 000 $, 40 ans maximum par serveur).',
    difficulty: 'INTERMEDIATE',
    reliability: 'OFFICIAL',
    gameVersion: V.dec4,
    synonyms: ['avant le wipe', 'checklist', 'liste', 'fin de cycle', 'wipe readiness', 'pre-wipe'],
    tags: ['wipe', 'checklist', 'années de peine'],
    src: [
      [
        'kefir-aide',
        'Le Raid fédéral convertit terrains, bases, armes et argent en années de peine et en autorité ; cosmétiques, pseudo, tutoriel, réglages et années de peine sont conservés.',
      ],
      ['steam-2026-12-04', 'Cumul d’années de peine limité à 40 par serveur (mise à jour du 04/12/2026).'],
      ['rob-run-app', 'Calculateur : 1 an par 500 000 $ confisqués, plafonds journalier et total (relevés par un site tiers).'],
    ],
    rel: ['meca-wipe-raid-federal', 'meca-annees-de-peine', 'guide-cycle-semaine'],
    body: `## À cocher
- [ ] Argent liquide dépensé en équipement utile ou blanchi
- [ ] Courrier réclamé (les récompenses non réclamées sont perdues si vous changez de serveur)
- [ ] Objets précieux sortis de la base (une base qui sera effacée n’est plus une épargne)
- [ ] Rappelé à vos coéquipiers le serveur suivant et l’heure d’ouverture (17 h UTC en Europe)
- [ ] Capture d’écran de ce que vous voulez garder en mémoire : le tableau des scores repart à zéro

## Ce qui est conservé
Cosmétiques, pseudo, avancement du tutoriel, réglages, années de peine. Le reste est converti en années de peine et en autorité.

## Chiffres relevés
D’après les données du jeu relayées par un site tiers, **1 an de peine par 500 000 $** de biens confisqués, jusqu’à **40 ans** par serveur ; depuis le 17/11/2026 existent aussi des plafonds journalier (40) et total (1 200). L’éditeur confirme les plafonds sans publier la formule : traitez ces chiffres comme **à confirmer**.`,
  },
  {
    slug: 'guide-taxes-pyramide',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'The power pyramid: from hobo to Shadow Governor',
    nameFr: 'La pyramide du pouvoir : du clochard au Gouverneur de l’ombre',
    summary:
      'Cinq niveaux : clochard, résident de lotissement, propriétaire de lotissement, propriétaire de district (clan obligatoire), Gouverneur de l’ombre (chef du clan qui tient le district central Highlands). Les taxes sur le blanchiment et le marché noir financent le sommet.',
    difficulty: 'EXPERT',
    reliability: 'OFFICIAL',
    gameVersion: 'annonce officielle du 28/10/2026',
    synonyms: [
      'pyramide',
      'taxes',
      'propriétaire',
      'gouverneur',
      'district',
      'shadow governor',
      'power pyramid',
      'settlement owner',
      'territoire',
    ],
    tags: ['taxes', 'clan', 'territoire'],
    src: [
      ['steam-2026-10-28', 'Annonce « ROB RUN’s Power Pyramid : From a Hobo to the Shadow Governor ».'],
      ['robrun-run', 'Lecture éditoriale des cinq niveaux et de la répartition des taxes.'],
      ['kefir-aide', 'Article « How do I become a settlement owner and earn income? » : récupérer sa part en personne.'],
    ],
    rel: ['guide-clans', 'guide-premiere-base', 'guide-blanchiment-banque', 'guide-avantages-lotissements'],
    body: `## Les cinq niveaux
| Niveau | Ce que c’est | Ce que cela donne |
| --- | --- | --- |
| Clochard | Sorti de prison, sans rien | Dormir chez Lenny |
| Résident de lotissement | Loue une parcelle | Base, livraisons, centre de vente, contrebande moins chère |
| Propriétaire de lotissement | Achète un lotissement | Loue des parcelles, perçoit des taxes sur le blanchiment et le marché noir ; non saisissable avant le Wipe |
| Propriétaire de district | Nécessite un clan | Une part des taxes de tout le district, blanchiment plus rapide |
| Gouverneur de l’ombre | Chef du clan qui tient le district central Highlands | Taxe tous les autres clans ; un seul dans tout le monde du jeu |

## À retenir
- Les taxes s’appliquent **là où l’argent devient sûr** (blanchiment) et sur les achats au marché noir.
- Le propriétaire doit **collecter sa part en personne**.
- Depuis le 04/11/2026, les titres de niveau 1 et les locations se paient en documents ; un lotissement ne peut pas être saisi avant le Wipe, mais cela ne protège pas votre base.
- Un seul Gouverneur existe : c’est un objectif de saison pour le plus grand clan organisé, pas un rang à viser seul.`,
  },
  {
    slug: 'guide-clans',
    kind: 'GUIDE',
    category: 'strategie',
    nameEn: 'Clans: size, roles and territory',
    nameFr: 'Clans : taille, rôles et territoire',
    summary:
      'Un clan compte jusqu’à 100 joueurs et n’existe que sur son serveur ; on peut changer de clan pendant un cycle. Fonder un clan exige de l’argent blanchi en banque. Prendre une entreprise exige de gagner un « sit-down » puis un affrontement contre un clan rival.',
    difficulty: 'EXPERT',
    reliability: 'OFFICIAL',
    gameVersion: V.aide,
    synonyms: [
      'clan',
      'équipe',
      'faction',
      'clan wars',
      'sit-down',
      'entreprise',
      'territoire',
      'business',
      'recruter des membres',
      'recrutement',
      'inviter des joueurs',
      'créer un clan',
      'rejoindre un clan',
      '100 membres',
    ],
    tags: ['clan', 'territoire', 'entreprise'],
    src: [
      ['kefir-aide', 'Article « How do I join or create a clan? ».'],
      ['steam-2026-10-02', '100 joueurs par clan, existence limitée au serveur, changement de clan possible en cours de cycle.'],
      ['robrun-city', 'Astuces du jeu : sit-down, conflit d’entreprise, bonus de district.'],
    ],
    rel: ['guide-taxes-pyramide', 'guide-jouer-en-groupe', 'guide-defense-base'],
    body: `## Chiffres
| Unité | Limite |
| --- | --- |
| Groupe | 3 joueurs |
| Clan | 100 joueurs |
| Portée du clan | un serveur |

## Prendre une entreprise
Consultez le tableau d’information à l’entrée de l’entreprise. Il faut **gagner un sit-down** puis **battre un clan rival** lors d’un affrontement : seuls deux clans ayant gagné leur sit-down s’affrontent. Une entreprise contrôlée rapporte des revenus et des bonus à tous les membres ; contrôler un district rapporte les taxes de ses lotissements.

## Organiser son clan
Le chef et les officiers gèrent les membres. L’éditeur liste comme fonctions de clan : attribuer des rôles, organiser des raids, prendre des territoires, mener des guerres de gangs, négocier des trêves. Prévoyez le serveur suivant avant la fin du cycle : les clans se reforment à chaque Wipe.

## À savoir
Pour participer à un conflit de clan, il faut avoir quitté son groupe ; on ne peut pas inviter un joueur déjà en conflit.`,
  },
  {
    slug: 'guide-avantages-lotissements',
    kind: 'GUIDE',
    category: 'base',
    nameEn: 'Settlement location benefits',
    nameFr: 'Avantages des lotissements',
    summary:
      'Certains lotissements (68 sur 510 par serveur) jouxtent une structure spéciale : réservoir (50 % de chance de sacs en plus), laboratoire (cuisson cristal 20 % plus rapide), usine d’équipement (−10 % sur l’équipement), poste de contrôle abandonné.',
    difficulty: 'EXPERT',
    reliability: 'TO_CONFIRM',
    gameVersion: V.wiki,
    synonyms: ['avantage', 'lotissement', 'réservoir', 'usine', 'location benefits', 'settlement benefit'],
    tags: ['lotissement', 'bonus'],
    src: [['wikijp-guides', 'Page « Settlement location benefits » (build 4055). Source unique.']],
    rel: ['guide-ferme-grow-room', 'guide-laboratoire-cristaux', 'guide-taxes-pyramide'],
    body: `| Structure | Effet pour les résidents | Par serveur | Lotissements |
| --- | --- | --- | --- |
| Réservoir | Chaque récolte de table a 50 % de chance de donner 1 à 2 sacs en plus | 2 | 9 |
| Laboratoire | Réacteur, congélateur et table de labo travaillent 20 % plus vite | 3 | 17 |
| Usine d’équipement | −10 % sur tous les équipements | 5 | 27 |
| Poste de contrôle abandonné | « La zone est entourée d’un poste de contrôle » (aucun chiffre) | 3 | 17 |

Le bonus appartient au lotissement : les locataires en profitent. Le propriétaire gagne un « taux de blanchiment accru » (valeur absente des données). Un joueur peut posséder jusqu’à 5 lotissements. Si vous cultivez ou cuisez, louez près d’un réservoir ou d’un laboratoire.`,
  },
  {
    slug: 'guide-equipement-budget',
    kind: 'GUIDE',
    category: 'equipement',
    nameEn: 'Loadout by budget',
    nameFr: 'Équipement par budget',
    summary:
      'Trois kits proposés pour un niveau de district : niveau 1 (~38 840 $), niveau 2 (~151 480 $), niveau 3 (~383 780 $), calculés au prix du portable de la base. La boutique de la ville vend le même équipement trois fois plus cher aux civils seulement.',
    difficulty: 'INTERMEDIATE',
    reliability: 'MULTI_SOURCE',
    gameVersion: V.wiki,
    synonyms: ['équipement', 'kit', 'budget', 'loadout', 'matériel', 'gear', 'meilleure arme', 'préparation'],
    tags: ['équipement', 'budget', 'arme', 'armure'],
    src: [
      ['wikijp-guides', 'Page « Robber loadout » : kits par niveau, prix au portable et en ville (build 4055).'],
      ['metaforge', 'Prix unitaires des armes, protections, sacs et poches identiques (recoupement ponctuel).'],
    ],
    rel: ['guide-choisir-arme', 'guide-combat-bases', 'guide-vehicules-acheter', 'meca-mort-et-pertes'],
    body: `Chaque kit prend, parmi ce que vend le portable de la base à ce niveau, l’arme qui abat une cible en armure moyenne le plus vite à 30 m (**hypothèse : tous les tirs touchent le corps**), plus l’armure, les plaques, les soins, le sac et la poche les plus forts.

| Rôle | Niveau 1 | Niveau 2 | Niveau 3 |
| --- | --- | --- | --- |
| Arme | KL-545 Mk1 (6 000 $) | JP-7 Mk1 (29 000 $) | AP Scalar Mk1 (115 000 $) |
| Armure | Moyenne, 50 pts (15 000 $) | Assaut, 75 pts (70 000 $) | Lourde, 100 pts (140 000 $) |
| Soins | Antidouleurs peu communs (500 $) | Antidouleurs épiques (1 600 $) | Injecteur légendaire (6 000 $) |
| Sac | Sac de sport peu commun, 30 cases (5 000 $) | épique, 42 cases (15 000 $) | légendaire, 54 cases (40 000 $) |
| Total du kit | ≈ 38 840 $ | ≈ 151 480 $ | ≈ 383 780 $ |

La boutique de la ville revend la plupart de ces objets **à trois fois le prix catalogue** et uniquement aux civils.

## Rentabilité
Les plus riches bâtiments ordinaires (club, cottage « house9 », station-service) rapportent de l’ordre de 90 000 à 120 000 $ par passage avec un sac assez grand : le kit niveau 1 est amorti en un passage, le niveau 3 en quatre ou cinq. Chiffres du wiki, **hors contenu des coffres**, donc prudents. Une arrestation coûte ce que contient le sac.`,
  },
  {
    slug: 'guide-choisir-arme',
    kind: 'GUIDE',
    category: 'equipement',
    nameEn: 'Choosing a weapon',
    nameFr: 'Choisir son arme',
    summary:
      'Dégâts, cadence, portée à pleins dégâts, chargeur et rechargement décident d’un combat. Le DPS affiché est théorique (aucun tir manqué). Plus l’armure est forte, plus il faut de tirs : l’armure Bastion double presque le temps pour vous abattre.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V.wiki,
    synonyms: [
      'arme',
      'fusil',
      'meilleur fusil',
      'DPS',
      'dégâts',
      'portée',
      'weapon',
      'tier list',
      'best weapon',
      'gun',
      'arme la moins chère',
      'moins chère',
      'le moins cher',
      'cheapest',
    ],
    tags: ['arme', 'DPS', 'portée'],
    src: [
      ['wikijp-guides', 'Page « Gunfight basics » : temps pour abattre selon la distance et l’armure (hypothèse : chaque tir touche).'],
      ['robrunbase', 'Page « best weapons » : tri par DPS, portée, chargeur ; palier calculé 60 % DPS, 25 % portée, 15 % chargeur.'],
      ['metaforge', 'Caractéristiques des 46 armes (dégâts, portée, chargeur).'],
    ],
    rel: ['guide-combat-bases', 'guide-equipement-budget', 'ap-scalar-mk1', 'kl-545-mk1', 'dp-9-mk1'],
    body: `## Lire les caractéristiques
- **Dégâts** par balle ; un tir à la tête ×1,5 sur toutes les armes.
- **DPS** = dégâts × cadence / 60 : théorique, sans tir manqué ni rechargement. Les fiches du site recalculent ce DPS et le marquent « estimation ».
- **Portée à pleins dégâts** : au-delà, les dégâts diminuent.
- Les versions Mk1/Mk2/Mk3 ne changent pas les dégâts de base (viseurs, recul, chargeur).
- Dégâts de fusil à pompe comptés **par plomb** (le nombre de plombs n’est pas toujours donné).

## Meilleures armes selon la distance (armure moyenne, tirs au corps)
| Distance | Trois plus rapides à abattre |
| --- | --- |
| 10 m | TAG-12K Mk1 (0,50 s), AP Scalar Mk1 (0,60 s), SR Reaper Mk1 (0,64 s) |
| 30 m | AP Scalar Mk1 (0,60 s), SR Reaper Mk1 (0,64 s), LM 249 Mk2 (0,68 s, butin uniquement) |
| 75 m | LM 249 Mk2 (0,68 s), SR Reaper Mk1 (0,72 s), STAR-H Mk3 (0,96 s) |

## Ce que ne disent pas les données
Recul, mobilité et bruit n’y figurent pas : essayez avant de choisir. Le palier de RobRun Base compare les armes **d’un même type** seulement.

## Durabilité
46 armes et 5 armures ont 3 points de durabilité ; elle baisse à chaque fois que vous êtes assommé ou tué (civils, prisonniers et hubs exceptés). La réparation est annoncée dans le jeu mais son prix n’est pas dans les données (l’éditeur la dit « prévue » le 13/11/2026).`,
  },
  {
    slug: 'guide-combat-bases',
    kind: 'GUIDE',
    category: 'equipement',
    nameEn: 'Gunfight basics',
    nameFr: 'Bases du combat : armure, tête, soins, grenades',
    summary:
      'Santé 100 ; l’armure est touchée avant la santé. Changer d’arme (0,25–0,5 s) est plus rapide que recharger (2,2–5 s). Les soins varient de 1,8 s (injecteur, en marchant) à 10 s (trousse, immobile). Une grenade à fragmentation tue à moins de 3 m sans armure.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: V.wiki,
    synonyms: ['combat', 'armure', 'tête', 'headshot', 'soin', 'recharger', 'grenade', 'gunfight', 'heal', 'armor', 'reload'],
    tags: ['combat', 'armure', 'soin'],
    src: [
      ['wikijp-guides', 'Page « Gunfight basics » (build 4055) : tous les temps sont calculés, aucun n’est mesuré.'],
      ['robrun-city', 'Astuces du jeu : les dégâts de gaz ignorent l’armure ; fumigènes et flashbangs désorientent.'],
    ],
    rel: ['guide-choisir-arme', 'guide-equipement-budget', 'meca-mort-et-pertes'],
    body: `## Armure et santé
La santé est de 100. Les coups touchent d’abord l’armure (un segment = 25). Exemple avec une KL-545 Mk1 à 30 m : sans armure 0,60 s (7 tirs), armure Bastion 1,50 s (16 tirs).

| Armure | Points | Temps pour abattre | Premier achat le moins cher |
| --- | --- | --- | --- |
| Aucune | — | 0,60 s | — |
| Légère | 25 | 0,80 s | 9 000 $ (déblocage + portable) |
| Moyenne | 50 | 0,90 s | 35 000 $ |
| Assaut | 75 | 1,10 s | 210 000 $ (boutique de la ville) |
| Lourde | 100 | 1,30 s | 420 000 $ (boutique de la ville) |
| Bastion | 100 (+25 % de blocage) | 1,50 s | non vendue |

## Réflexes
- À sec en plein combat : **changez d’arme** plutôt que recharger.
- Viser la tête : ×1,5 (à 30 m, la moitié des tirs à la tête réduit 0,60 s à 0,48 s avec l’AP Scalar Mk1).
- Épauler prend 0,15–0,3 s ; marcher en visant 2,1 m/s.

## Soins
La santé revient seule 5 s après un coup (20/s), mais seulement jusqu’à 20 pour les criminels et policiers (100 pour les civils).
| Objet | Effet | Durée | En mouvement |
| --- | --- | --- | --- |
| Injecteur légendaire | +80 en 5 s | 1,8 s | oui |
| Antidouleurs épiques | +40 | 2,65 s | oui |
| Trousse (AFAK) | +100 | 10 s | non |

## Grenades
Fragmentation : 300 de dégâts à moins de 2 m (portée 7 m) ; tue en un coup à moins de 3 m sans armure. Les dégâts de gaz ignorent l’armure (texte du jeu).

## Quand on tombe
Un coup critique vous assomme ; vous rampez à 0,65 m/s. Un criminel qui meurt ne réapparaît pas en ville et lâche ce qu’il porte. Les civils ne peuvent pas infliger de dégâts.`,
  },
  {
    slug: 'guide-problemes-techniques',
    kind: 'GUIDE',
    category: 'technique',
    nameEn: 'Troubleshooting: errors, anti-cheat and performance',
    nameFr: 'Dépannage : codes d’erreur, anti-triche, performance',
    summary:
      'Les codes E-0101 à E-0904 renvoient à quatre causes : réseau, version, compte Steam, anti-triche. Réparer les fichiers, relancer par Steam et vérifier Secure Boot règlent la plupart des cas. Le jeu exige Windows 10 64 bits, DirectX 11 et 20 Go.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: 'centre d’aide, relu le 10/12/2026',
    synonyms: [
      'erreur',
      'plantage',
      'bug',
      'EAC',
      'easy anti-cheat',
      'code erreur',
      'E-0501',
      'il2cpp',
      'FPS',
      'crash',
      'impossible de se connecter',
      'secure boot',
      'TPM',
      'getting player data',
    ],
    tags: ['erreur', 'support', 'EAC'],
    src: [
      [
        'kefir-erreurs',
        'Guides officiels des codes E-01xx (réseau), E-03xx (version), E-04xx (compte), E-05xx (anti-triche), E-06xx/E-09xx.',
      ],
      ['kefir-aide', 'Configuration requise, FPS, écran rouge, il2cpp, discussion vocale.'],
      ['wikijp-guides', 'Ordre des écrans de chargement (« getting player data » = attente du serveur).'],
    ],
    rel: ['meca-anticheat-serveurs', 'guide-regles-et-bannissement', 'guide-mode-streamer'],
    body: `## Configuration requise (officielle)
Windows 10 ou plus récent (64 bits), DirectX 11, connexion Internet, 20 Go. **Minimum** : i5-6600K / Ryzen 5 1600, 12 Go de RAM, GTX 1050 Ti / RX 580 / Arc A380. **Recommandé** : i5-9600K / Ryzen 5 3600, 16 Go, RTX 2070 / RX 5700 XT / Arc B570.

## Que signifie le code ?
| Code | Cause | Que faire |
| --- | --- | --- |
| E-0101 / E-0110 | Pas de connexion au serveur de configuration | Vérifier Internet |
| E-0102 | Données corrompues ou bloquées (Wi-Fi invité, antivirus) | Réseau domestique, désactiver le proxy |
| E-0124 | Erreur interne de chargement | Vérifier l’intégrité des fichiers dans Steam |
| E-0201 / E-0202 | Connexion perdue / serveur d’authentification muet | Relancer, vérifier le fournisseur d’accès |
| E-0301 à E-0304 | Version obsolète ou données incohérentes | Mettre à jour, attendre 10–15 min |
| E-0401, E-0406, E-0407 | Authentification Steam | Steam en ligne, bon compte, relancer |
| E-0403 / E-0404 | Epic Online Services | Intégrité des fichiers, exception antivirus |
| E-0501 / E-0502 | Anti-triche absent ou bloqué | Lancer par Steam, stopper l’antivirus |
| E-0503 | Violation de sécurité EAC | Vérifier les fichiers, changer de type de connexion |
| E-0510 à E-0512 | Démarrage sécurisé non vérifié | Vérifier UEFI et Secure Boot (msinfo32) |
| E-0601 | Clavier et souris non détectés | Pas de bureau à distance ni de streaming |
| E-0904 | Erreur interne | Relancer ; sinon contacter le support |

## Autres cas
- **Bloqué sur « getting player data »** : l’attente vient du serveur ; patientez et relancez avant de réparer les fichiers.
- **FPS qui s’effondre en bougeant la souris** : abaisser la fréquence d’interrogation de la souris.
- **Écran rouge** : désactiver le HDR dans Graphismes.
- **Voix** : autorisations du micro, bon périphérique, exceptions antivirus.

Le support se contacte par courriel avec votre identifiant de joueur (touche Échap).`,
  },
  {
    slug: 'guide-regles-et-bannissement',
    kind: 'GUIDE',
    category: 'technique',
    nameEn: 'Rules, bans and fair play',
    nameFr: 'Règles, bannissements et fair-play',
    summary:
      'Triche, exploitation de bugs, automatisation, contournement de l’anti-triche, vente d’objets ou de comptes contre de l’argent réel : bannissement de 24 heures à 5 ans. L’encyclopédie n’explique aucune de ces techniques.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: 'politique de bannissement, mise à jour du 02/12/2026',
    synonyms: ['bannissement', 'ban', 'triche', 'cheat', 'règles', 'anti-triche', 'exploit', 'bug', 'smurf', 'fair play', 'ban policy'],
    tags: ['règles', 'ban', 'triche'],
    src: [
      ['kefir-bannissement', 'Politique de bannissement officielle.'],
      [
        'kefir-aide',
        'Article « What are the community rules? » : triche, exploitation de bugs, échange contre argent réel, harcèlement, spam, divulgation interdits.',
      ],
      ['steam-anticheat', 'Plus de 200 000 comptes bloqués ; bannissements matériels étudiés.'],
    ],
    rel: ['meca-anticheat-serveurs', 'guide-problemes-techniques'],
    body: `## Ce qui peut mener à un bannissement (extraits reformulés)
- Vendre ou revendre des objets ou de la monnaie du jeu, en proposer ou en faire la publicité.
- Utiliser des outils de collecte de données ou d’automatisation (robots, scripts).
- Intervenir sur les échanges entre serveurs et jeu, les déchiffrer ou surcharger les serveurs.
- Faire de faux signalements au support ou l’insulter.
- Proposer des services en jeu contre un paiement hors du jeu.
- Chercher un avantage par des moyens non prévus : « stream sniping », exploitation de bugs, triche et logiciels non autorisés, contournement de l’anti-triche, comptes multiples (« smurfing »), aider d’autres joueurs à le faire.

La durée va de **24 heures à 5 ans**, sans préavis ; le personnage et la progression ne sont pas réinitialisés pendant un bannissement (sauf si un Wipe survient). On peut faire appel auprès du support ; l’éditeur n’est pas tenu de détailler ses motifs ni ses méthodes de détection.

## Position de cette encyclopédie
Aucune technique de triche, d’exploitation de bug, de contournement de l’anti-triche ou de compte multiple n’est décrite ici. Un contenu de ce type, s’il est signalé, est refusé à la publication.`,
  },
  {
    slug: 'guide-mode-streamer',
    kind: 'GUIDE',
    category: 'technique',
    nameEn: 'Streamer Mode',
    nameFr: 'Mode streamer',
    summary:
      'Paramètres > Social > Mode streamer masque votre identifiant, les identifiants de serveur et les noms de lotissement (« Hidden »), retire de la carte les marqueurs de votre domicile et des points de perception, et coupe la radio des véhicules. Une intégration OBS/Streamlabs est expérimentale.',
    difficulty: 'BEGINNER',
    reliability: 'OFFICIAL',
    gameVersion: 'centre d’aide, relu le 10/12/2026',
    synonyms: ['streamer', 'streaming', 'OBS', 'Streamlabs', 'cacher', 'stream sniping', 'streamer mode'],
    tags: ['streamer', 'confidentialité'],
    src: [
      ['kefir-aide', 'Article « What is Streamer Mode? ».'],
      ['steam-anticheat', 'Intégration OBS Studio et Streamlabs Desktop expérimentale (01/12/2026).'],
      ['steam-2026-12-04', 'Pseudo du propriétaire de lotissement masqué pour les non-membres (04/12/2026).'],
    ],
    rel: ['guide-regles-et-bannissement', 'guide-problemes-techniques'],
    body: `## Activer
Paramètres → Social → **Mode streamer**.

## Ce que cela change (sans connexion à OBS/Streamlabs)
- Votre UID, les identifiants de serveur et les noms de lotissement deviennent « Hidden ».
- Les marqueurs de votre domicile, de ceux des membres du groupe et des points de perception de taxes disparaissent de la carte globale.
- Les registres de propriétés et de ventes sont masqués.
- La carte globale s’ouvre dézoomée, sans être centrée sur votre base.
- La radio des véhicules est coupée pour vous.

**Limites** : les noms de serveurs dans la liste restent visibles ; le bouton « Copy Server ID » copie le vrai identifiant. Pour masquer l’image, configurez l’intégration expérimentale dans votre logiciel de diffusion.

Le « stream sniping » (utiliser le direct d’un autre joueur pour s’avantager) est sanctionnable.`,
  },
];
