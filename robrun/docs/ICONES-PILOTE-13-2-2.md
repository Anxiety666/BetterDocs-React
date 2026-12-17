# Icônes premium — essai de neuf icônes (pilote, 17/12/2026)

Essai autorisé expressément : **9 icônes, plafond strict 0,23 pollen reprises comprises, réserve de sécurité 0,15 pollen, aucune recharge automatique, lot d'essai seulement** (pas la bibliothèque). **Rien n'est déployé en production** ; `game-icons.manifest.json` reste vide. Les noms et logos du projet sont provisoires : aucune icône ne porte de texte ni de logo.

## 1. Dépense réelle

| Planche | Contenu | Prix attendu | Prix mesuré | Tâche |
| --- | --- | --- | --- | --- |
| A | Quartier général, Encyclopédie, Académie, Strategy | 0,05625 | **0,05625** | j025 |
| B | Live, Intelligence, Banque, Opérations | 0,05625 | **0,05625** | j026 |
| C | Trophée + 3 objets d'appoint (médaille, clé, lampe) | 0,05625 | **0,05625** | j027 |
| **Total** | 3 planches 2×2, 2000 × 2000 (4 MP), flux.2-pro | 0,16875 | **0,16875** | lot b001 |

- Plafond de l'essai : 0,23 → **0,06125 non dépensé**. Aucune reprise nécessaire pour les neuf icônes demandées. Une reprise (0,05625) aurait encore tenu sous le plafond (0,225) mais l'outil réserve 0,0703 avant un appel, donc l'aurait refusée : j'ai préféré ne pas la lancer.
- Solde payant avant : 1,40125 ; après : **1,2325**. Dépense cumulée de l'atelier : **0,7675 / 1** autorisé ; marge de sécurité (0,15) intacte. Solde vérifié avant chaque génération ; recharge automatique : jamais.
- **Le prix au mégapixel est confirmé** : 0,01125 × MP + 0,01125 par génération = 0,05625 pour 4 MP (mesuré 3 fois), après 0,03375 pour 1,05 MP. L'outil a signalé une « alerte » à la première planche (le coût appris portait sur 1 MP) : le coût mesuré est conforme à la formule, il a été enregistré (`budget.json`), les deux planches suivantes n'ont plus déclenché l'alerte.
- Le filtre de luminance de l'atelier (« trop claire ») a marqué les planches `rejected` : ce filtre est fait pour des scènes sombres, il ne s'applique pas à des planches d'icônes sur fond clair. Les fichiers sont conservés tels quels.

## 2. Ce que le modèle a livré (et n'a pas respecté)

- **Fond demandé : magenta pur #FF00FF. Fond obtenu : mauve (A et B) ou rose (C), pas magenta.** Le consigne « pas de gris » a été suivie, la couleur exacte non.
- **Ombres portées au sol** malgré la consigne « no cast shadow on floor » (B surtout).
- **Gouttières blanches** entre les cellules de la planche B ; **médaille de la planche C coupée par le haut** (ruban hors cadre).
- **Reflets du fond sur les métaux** (dominante rosée sur la mallette, le coffre, le module) : lumière de rebond du fond, inhérente à l'image.
- Matières, éclairage, perspective et cohérence d'ensemble : **bons** (acier rayé, laiton, cuir, toile, circuits, billets) ; aucun texte lisible, aucun logo ; quelques micro-glyphes illisibles (plaque Strategy, voyant de la parabole).

## 3. Détourage local (gratuit)

Script `tools/imagegen/icons-cutout-pilote.py` (Pillow, numpy, scipy, OpenCV ; aucun envoi externe). L'ancien script à clé magenta fixe ne convenait pas : couleur dominante du fond mesurée par tuile, ombre reconnue par sa teinte (même direction de chromaticité, plus sombre), fond retenu seulement s'il touche le bord ou est un trou de la couleur du fond (anses du trophée), purge des franges, lissage du masque, **décontamination** (la couleur d'un pixel de bord est remplacée par celle du plus proche pixel intérieur), recadrage carré. Originaux jamais modifiés.

| Icône | Contour | Remarques |
| --- | --- | --- |
| Quartier général | propre | dominante rosée légère sur le flanc |
| Encyclopédie | propre | signet et laiton nets |
| Académie | propre | gland doré net |
| Strategy | propre | plaque + boussole nettes |
| Live | correct | petite entaille au bord droit de la parabole |
| Intelligence | propre | objet très plat : peu lisible sous 48 px |
| Banque | **moyen** | bord gauche/bas légèrement irrégulier (objet sombre de teinte proche de l'ombre) |
| Opérations | **moyen** | bas du sac légèrement dentelé |
| Trophée | propre | anses transparentes, aucun résidu rose |
| (appoint) médaille, clé, lampe | **non retenus** | ruban mauve = couleur du fond (coupé) ; intérieur de l'anneau de la clé et frange sous la lampe imparfaits |

Résultats : `detourees/<nom>.png` (sans perte), `.webp`, et 24/32/48/64/128/256/512 px. Aucune frange magenta visible sur fond sombre ni clair pour les 7 icônes « propres/correctes » ; défauts de bord résiduels sur Banque et Opérations (visibles à 256–512 px, peu à 64 px et en dessous).

## 4. Lisibilité par taille

| Taille | Verdict |
| --- | --- |
| 24 px | silhouettes distinctes : trophée, livre, toque, parabole, mallette ; **module Intelligence et plaque Strategy deviennent des rectangles sombres/gris** |
| 32 px (menu) | lisible pour 8/9 ; Intelligence limite |
| 48–64 px | toutes lisibles, matières perceptibles |
| 128–512 px | rendu premium, détails (circuits, billets, carte) nets |

**Enseignement pour la bibliothèque** : privilégier des objets à silhouette verticale ou compacte (trophée, parabole, livre) plutôt que des objets larges et plats vus de dessus, qui s'écrasent aux petites tailles. Un menu à 28–32 px est le bon usage des icônes d'univers ; au-dessus de 64 px elles brillent (cartes, en-têtes, récompenses).

## 5. Démonstration isolée (rien n'est modifié dans le site)

- **Sur le vrai site** (serveur de démonstration, faux Discord, base copiée) : `tools/icons-pilot-demo.mjs` sert les images par interception réseau du navigateur et les injecte dans le DOM (menu latéral, barre d'onglets mobile, titre de page, bouton « Envoyer » de l'assistant). Captures : accueil, encyclopédie, académie, STRATEGY, LIVE, assistant, banque, opérations, classement, en ordinateur (1440 px) et Pixel 7, plus la feuille « Menu » mobile (`captures/`). Seules les neuf entrées gardent une icône premium ; les autres icônes fonctionnelles (annonces, membres, aide…) restent filaires : le menu ne devient pas un étalage.
- **Planche de rendu** (`planche-demo.html`, captures `planche-pc.png`, `planche-p7.png`) : cartes d'univers, boutons, récompenses (trophée, parcours terminé), quatre embeds Discord (banque, opération, LIVE, assistant), galerie 24 → 512 px sur fond sombre et clair. Les embeds et récompenses sont des **maquettes** (ces éléments n'ont pas d'équivalent visuel exploitable dans le site actuel) ; la vraie intégration Discord se ferait par la vignette (`thumbnail`) d'un embed à partir d'une URL publique, ce qui suppose d'héberger les images.
- Limite : sur téléphone, la barre d'onglets regroupe l'entrée « ZOBIUM » : elle n'affiche qu'une seule icône (celle de la première page du groupe), ce qui est trompeur sur STRATEGY ; à traiter lors d'une vraie intégration.

## 6. Droits d'usage (vérification du 17/12/2026)

| Niveau | Constat |
| --- | --- |
| Modèle FLUX.2 Pro (BFL) | accessible par API seulement ; conditions API BFL (révisées le 4 août 2026) : « you own all right, title, and interest in and to Output », usage personnel **et commercial** autorisé **entre BFL et son client** ; interdiction de retirer les Content Credentials, de ré-entraîner un modèle sur les sorties |
| Pollinations (intermédiaire, « Terms » du **13/12/2026**, relues ce jour dans un navigateur) | **aucune clause ne dit à qui appartiennent les sorties** ni ne garantit l'usage commercial ; « Model licences vary; verify before commercial use » ; les sorties « may be incomplete, inaccurate… You are responsible for reviewing outputs » ; aucune indemnisation |
| Content Credentials (C2PA) | **aucun** `c2pa`/`jumb` détecté dans les trois planches JPEG ; les WebP/PNG détourés n'ont aucune métadonnée (aucun retrait d'information présente) |
| Protection par le droit d'auteur | non garantie pour une image produite par IA (dépend du pays) |

**Conclusion** : droit d'usage commercial **non établi par écrit pour le clan** (le contrat BFL lie BFL à Pollinations). Le caractère privé du site ne vaut pas autorisation. Usage retenu : **démonstration et maquettes internes, aucune diffusion publique, aucun déploiement**. Pour lever la réserve avant la bibliothèque : confirmation écrite de Pollinations (usage des sorties FLUX.2 Pro du compte du clan) ; mention « Illustrations générées par IA » sur le site ; conservation des originaux et de la provenance. Même statut que les scènes (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`).

## 7. Nouvelle estimation pour les 158 icônes

Base : prix mesuré **0,05625 par planche 2×2 de 4 MP** (confirmé), 4 icônes par planche → **40 planches**.

| Scénario | Planches | Coût |
| --- | --- | --- |
| Sans reprise | 40 | **2,25 pollen** |
| Reprises 30 % (12 planches) — hypothèse précédente | 52 | **2,93 pollen** |
| Reprises 15 % (6 planches) — plausible d'après l'essai : 0 reprise sur 3 planches, mais défauts de fond récurrents | 46 | **2,59 pollen** |

- **Solde payant actuel : 1,2325 pollen**, budget cumulé autorisé restant : 0,2325 (1 − 0,7675) dont 0,15 de marge. La bibliothèque **dépasse donc le solde** : il faudrait une **nouvelle autorisation** et une recharge d'environ **1,4 à 1,8 pollen** (à votre décision, jamais automatique). Je ne lance rien.
- Les planches ne sont plus à reprendre pour le fond : le détourage local gère un fond non magenta ; en revanche **demander des objets à silhouette lisible** et **une cellule cadrée plus petite** (ruban coupé) réduira les reprises.
- Alternative moins chère : planches 3×3 sur 4 MP = 0,05625 pour 9 icônes (26 planches, 1,46 pollen) mais ≈ 650 px par icône ; acceptable pour des icônes affichées ≤ 256 px, insuffisant pour les originaux de 1024 px. À arbitrer.

## 8. Ce qui reste à décider (par vous)

1. Valider (ou non) le style : réalisme « inventaire de jeu », matières, dominante rosée à neutraliser éventuellement par étalonnage local.
2. Autoriser (ou non) la bibliothèque complète et son plafond.
3. Demander la confirmation écrite des droits à Pollinations avant tout usage au-delà de la démonstration.
