# Direction artistique des univers EL ZOBIUM

Source machine : `tools/imagegen/universes.json` (sujets, modèles, coûts). Ce document en donne la logique. **Aucune génération n'est lancée** : tout ce qui est « prévu » attend la validation artistique et financière.

## 1. Le monde commun : « le Complexe »

Un ancien site industriel et militaire fortifié, repris par un clan. **Chaque univers du site est un lieu différent du même complexe, à une heure différente de la nuit.** Ainsi les images se ressemblent par leur monde (matières, lumière, grain) mais ne se répètent jamais (lieu, heure, focale, objet).

Constantes (garantissent l'appartenance au même monde) :
1. Une lampe ambrée toujours visible dans le cadre.
2. Une seule seconde lumière par univers, de sa teinte.
3. Noirs légèrement relevés : le texte du site reste lisible.
4. Zone calme à gauche (bureau) / en haut (téléphone), sujet à droite ou en bas.
5. Personne au premier plan ; silhouettes lointaines seulement pour le clan et les opérations.
6. Matières : acier usé, béton, bois patiné, laiton. Architecture industrielle moderne uniquement (les modèles GPT dérivent vers des pagodes : écartés).

Clichés refusés : cerveau/hologramme/robot (Intelligence), pièces/cadenas/graphiques (Finances), mortier/ampoule (Académie), globe/ondes (Live), néon cyberpunk, poignées de main, engrenages-boucliers (Administration). Le « negativeAddendum » de `universes.json` les ajoute au prompt.

## 2. Un univers = un lieu, une heure, une lumière

| Univers | Lieu | Heure | Seconde lumière | Focale / cadrage | Objet signature | Statut |
| --- | --- | --- | --- | --- | --- | --- |
| Connexion | Portail du complexe sous la pluie | Nuit | rouge de balise | 24 mm, contre-plongée | le portail (le seuil) | **générée** |
| Quartier général | Salle de commandement souterraine | Avant l'aube | voyant rouge de table | 35 mm | table tactique lumineuse | **générée** |
| Encyclopédie | Salle d'archives | Hors du temps | ambre bas de lampe de bureau | 50 mm, très faible PDC | tiroirs d'archives, boussole, loupe | prévue |
| ZOBIUM ACADEMY | Cour d'entraînement | Aube | vert froid des projecteurs | 28 mm, plongée, ascendante | l'escalier de béton (progression) | prévue |
| ZOBIUM STRATEGY | Atelier d'équipement | Soirée | orange de baladeuse | 35 mm serré | établi, étau, outils | **générée** |
| ZOBIUM LIVE | Poste relais radio sur le toit | Crépuscule | turquoise de voyants d'état | 40 mm, plateforme | mât d'antenne, racks radio | prévue |
| ZOBIUM INTELLIGENCE | Bureau d'analyste | Heure bleue | bleu froid de fenêtre | 85 mm | fichier à tiroirs, jumelles | prévue |
| Opérations | Dépôt de véhicules | 4 h du matin | feux arrière rouges | 35 mm au ras du sol | convoi avant le départ | prévue |
| Clan et membres | Réfectoire du hangar | Soirée | violet de crépuscule | 35 mm chaleureux | poêle, vestes aux crochets | prévue |
| Finances et banque | Économat | Lumière sobre | violet sourd | 50 mm symétrique | cage de caisses, balance | optionnelle |
| Administration | Salle technique | — | aucune | 100 mm macro | tableau de commande | **non prévue** (en-tête fonctionnel) |
| Aide et compte | Poste d'accueil | Nuit douce | ambre plus clair | 50 mm, plus lumineux | comptoir, trousse, thermos | prévue |
| El Zobbot | Nature morte récurrente | tous | voyant ambre | 85 mm | **la lanterne de signal** à lentille ambrée | prévue |

**Hiérarchie de la teinte** (déjà dans le site : `data-u`/`--u`) : rouge QG/connexion/opérations, ambre encyclopédie, vert académie, orange strategy, turquoise live, bleu intelligence, violet clan/finances, gris administration/aide. L'image porte la même teinte que l'interface de l'univers.

**Lisibilité** : le voile `.da-photo` (dégradé sombre à gauche) est obligatoire ; le contraste du titre est vérifié par `tools/imagegen/verify.mjs` (axe) sur ordinateur, iPhone SE et Pixel 7. Finances et administration : bandeau réduit, plus sombre, ou aucune image (pages de chiffres et de réglages).

## 3. Cohérence entre générations

- Même bloc de style (`world.commonStyle`) + sujet de l'univers + addendum négatif.
- Même résolution native (1536 × 1024), même graine de base par univers (+ pas de 100 par essai).
- Étalonnage commun contrôlé à l'œil et par mesures (luminance moyenne 40–90, contraste ≥ 25) dans `lib/quality.mjs`.
- Si FLUX.2 Pro refuse (modération : armes, équipement offensif), Seedream 5.0 Pro, avec un style sans le mot « military » ; sinon reformuler le sujet, **ne jamais contourner**.

## 4. El Zobbot et les embeds Discord

**Identité d'El Zobbot** : pas un robot humanoïde (cliché). Un **objet** : la lanterne de signal du Complexe, une lentille ambrée qui veille. Elle réapparaît en pastille 256 × 256 (thumbnail) et en détail d'angle des bandeaux. Les couleurs des embeds du bot (`commands/design.ts`) restent la référence pour la teinte.

Format : bandeau **1200 × 400** (3:1), WebP ≤ 150 Ko, pastille 256 × 256. Discord affiche les images d'embed à ~520 px de large : le sujet reste dans le tiers central, rien d'essentiel aux bords. **Hébergement à trancher** : pièce jointe `attachment://` (aucune dépendance externe, mais l'image est renvoyée à chaque message) ou chemin public du site (`/embeds/…`, comme `/scenes/`). Ne jamais mettre de donnée de membre ni de montant dans l'image.

| Embed | Teinte | Concept d'image |
| --- | --- | --- |
| Annonces | ambre | cadre d'affichage en acier sous une lampe, papier **vierge**, pluie sur le métal |
| Départ collectif | rouge | file de camions génériques dans un tunnel de portail, feux arrière rouges, brouillard, portail ouvert |
| Classements | orange | trois caisses d'acier de hauteurs différentes (podium) sous une baladeuse |
| Bilans financiers | violet | étagères ordonnées de caisses scellées, une lampe, symétrie, **aucune pièce ni billet** |
| Conseil du jour | vert | établi à l'aube, feuille de croquis vierge, crayon, thermos, petite lanterne |
| Alerte d'ouverture des serveurs | turquoise | lourde porte blindée entrouverte, lumière turquoise sur le béton mouillé |

Les concepts sont décrits en prompts dans `universes.json` (`embeds`) ; non générés.

## 5. Pièges à éviter (retours d'expérience de la démonstration)

- Les panneaux « avertissement » lisibles apparaissent même avec « no text » : ajouter « no signs, no posters, no readable writing on any surface ».
- Les GPT Image dérivent vers l'architecture asiatique ; Seedream vers le médiéval/fantastique sur un portail : toujours nommer l'architecture moderne industrielle.
- Les sujets d'armes ou d'équipement offensif sont refusés par la modération de FLUX.2 Pro (422, non facturé) : parler d'atelier, d'outils, d'établi.
- Le catalogue de tarifs peut être faux : se fier au coût mesuré (`budget.json › costs`).

## 6. Ordre de généralisation proposé (à valider)

1. Encyclopédie, Académie, Live, Intelligence (4 univers principaux du menu « Explorer »/« Préparer »).
2. Opérations, Clan et membres, Aide et compte.
3. El Zobbot (lanterne) puis les 6 bandeaux d'embed.
4. Finances (optionnel), Administration (non prévue).

Coût : voir `docs/dossier-illustrations/05-PLAN-DE-GENERALISATION.md`.
