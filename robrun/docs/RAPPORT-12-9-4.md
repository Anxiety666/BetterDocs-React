# Rapport 12.9.4 — EL ZOBIUM EXPERIENCE : finition artistique et ergonomique

## Illustrations (4 nouvelles, FLUX.2 Pro, 1536×1024, réussite au premier essai)
Encyclopédie (salle d'archives), ZOBIUM ACADEMY (cour d'entraînement), ZOBIUM LIVE (poste de relais radio), ZOBIUM INTELLIGENCE (bureau d'analyste, lumière froide). Originaux, variantes et provenance : `assets/illustrations/originaux/`. Versions optimisées WebP : `apps/web/public/scenes/` (1044,6 Ko pour 7 scènes, budget conseillé 1100 Ko). Les versions téléphone (`-tel.webp`) sont des recadrages centrés, à relire visuellement.

## Bilan financier
Avant 0,43 pollen. Après **0,59875** (+0,16875) : 4 générations FLUX.2 Pro × 0,03375 = 0,135, plus **0,03375 non prévu** : une ancienne tâche de la file (strategy, `j018`, refusée auparavant par la modération) a été relancée automatiquement pendant `run --paid-budget` ; image conservée en alternative, non retenue. Dans les limites autorisées (≤ 1,0 ; marge 0,15 respectée ; reste ≈ 0,25 sous le plafond effectif). Leçon : vérifier la file avant chaque exécution.

## Licences
Non confirmées pour un usage commercial : voir `LICENCES-ILLUSTRATIONS-12-9-4.md` (conditions Pollinations et BFL illisibles depuis l'environnement). Usage restreint au site privé du clan.

## Corrections ergonomiques (vérifiées sur le build de production, ordinateur / iPhone SE / Pixel 7)
- Illustration du QG visible sur téléphone (n'était plus masquée), voile vertical adapté.
- Carte « prochaine opération » compacte sur téléphone ; état vide réduit (titre plus petit, texte masqué).
- Connexion : héros court, bouton Discord dans le premier écran, libellé sur une ligne.
- Motifs vectoriels supprimés au-dessus des vraies illustrations ; en-têtes STRATEGY/immersifs avec photo, bannière STRATEGY ≈ 320 → 190 px.
- Encyclopédie, Académie, LIVE, Renseignements : illustration comme fond d'en-tête.

## Expérience
Nouvelle section d'accueil « Se balader dans les univers » : cartes éditoriales avec illustration, une par univers accessible (filtrées par les droits du menu ; le contrôle réel reste côté serveur), zoom léger au survol uniquement si les animations sont autorisées.

## El Zobbot
Galerie régénérée (134 messages, 18 planches `docs/captures-zobbot/`). Examen : les embeds restent courts (≤ 1,2 k caractères), sans image décorative. Aucune refonte des constructeurs de messages cette fois (pas de régression risquée) ; concepts de mascotte « lanterne » : `MASCOTTE-LANTERNE-CONCEPTS.md`, aucune dépense.

## Validation
Format, lint, typecheck OK ; **tests complets verts (suite finale relancée)** ; build de production OK ; captures de production sans échec (15).
## Suite de finition (5 points demandés avant clôture)
**1. Atelier sécurisé** (`tools/imagegen/lib/batch.mjs`, 7 tests `imagegen-batches`) : chaque lot (`batch-create`) a son identifiant et son budget ; `run --batch=<id>` est obligatoire (sans lot : erreur, aucune dépense) et ne lance que les tâches `pending` de ce lot ; les anciennes tâches sans lot sont mises hors service une fois (`inactive`) ; une tâche refusée (modération 422) passe à `refused`, n'est jamais relancée seule et est traitée comme potentiellement facturée ; solde relu après chaque appel (illisible ou en hausse = arrêt, code 5). Cause de l'incident `j018` : refus de modération laissé « en attente » puis rejoué. **Aucune nouvelle génération** : dépense inchangée, 0,59875 / 1.

**2. Visuel** : cadrage propre à chaque scène sur téléphone (`SCENE_FOCUS`, variable `--focus`), les 7 planches téléphone relues ; données volatiles masquées de façon stable (dates absolues, comptes à rebours, conseils et découvertes du jour). Écarts relus (22 pages modifiées attendues : connexion, accueil, encyclopédie, académie, LIVE, renseignements, STRATEGY sur 3 appareils, plus une date non masquée de la banque, corrigée) puis **références régénérées par mes soins** ; relance de contrôle : 51/51 passés, 0 échec.

**3. Identité des univers** : LIVE = centre « direct » (actualisation 90 s onglet visible, « Nouveau » depuis la dernière visite, local au navigateur) ; ACADEMY = carnet de 5 jalons calculés sur la progression réelle ; STRATEGY = onglet mémorisé et partageable (`?onglet=`), clavier fléché, « Sur l'établi » ; ENCYCLOPÉDIE = pistes de lecture ; INTELLIGENCE = grille de lecture des sources ; accueil = balade dans les univers.

**4. El Zobbot** (revue qualitative des 134 messages) : conseils réservés à l'administrateur retirés des messages publiés (visibles seulement dans les modèles/l'assistant), corps « détaillé » structuré, rapports financiers avec le solde de la banque en tête, unité réelle « pièces », exemples d'aperçu alignés sur la structure réelle. Messages déjà bons conservés. Galerie régénérée.

**5. Licences** : conditions Pollinations lues (rendu navigateur) : aucun transfert ni garantie de droits commerciaux sur les sorties, « vérifier avant usage commercial » ; BFL/Seedream **illisibles** (`bfl.ai` bloqué). Réserve maintenue, site privé uniquement, pas de redistribution (`LICENCES-ILLUSTRATIONS-12-9-4.md`).

**Contrôles ciblés** : axe-core 0 violation sur les 7 pages modifiées (3 appareils) ; parcours a11y manuel 10/10 (un débordement à 320 px sur la connexion trouvé et corrigé) ; Lighthouse production locale (non Railway) : performance 99–100, accessibilité 100, LCP mobile 0,8–1,8 s, CLS ≤ 0,021. Les contrastes sur photo ne sont pas calculables par axe (« à vérifier » restant) : relus visuellement.

## Limites honnêtes
- Licences BFL / Seedream non vérifiées à la source (domaine bloqué) ; mesures Lighthouse sur machine de travail, pas Railway ; versions téléphone = recadrages dérivés.
- Aucune validation Discord réelle ; pas de mesure Railway.
- Pas d'animations d'entrée ajoutées au-delà du survol des cartes ; la personnalité par univers repose surtout sur illustrations et couleurs existantes.
