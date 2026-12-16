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
Format, lint, typecheck OK ; **1708 tests passés** (6 ignorés) ; build de production OK ; captures de production sans échec (15).
## Limites honnêtes
- Axe, Lighthouse et parcours a11y n'ont **pas** été relancés pour cette phase ; la suite de références visuelles n'a pas été mise à jour (les pages ont changé : références à régénérer explicitement avec `npm run visual:update` après relecture).
- Données de démonstration stables pour les comparaisons visuelles : non faites (dates de la démo variables).
- Aucune validation Discord réelle ; pas de mesure Railway.
- Pas d'animations d'entrée ajoutées au-delà du survol des cartes ; la personnalité par univers repose surtout sur illustrations et couleurs existantes.
