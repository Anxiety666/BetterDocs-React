# Piste graphique permanente

Décision du propriétaire (23/12/2026) : le graphisme n'est plus repoussé à une phase ultérieure. Il avance **en parallèle** de chaque phase de développement, comme une piste à part entière.

## Règle de livraison
Aucune phase n'est livrée sans son **volet graphique**, au même niveau d'exigence que les tests :
1. **Inventaire en début de phase** : écrans, messages Discord, états vides/erreur et objets nouveaux ; pour chacun, illustration existante réutilisée, ou ressource à produire (nom, usage, format, taille).
2. **Production pendant la phase**, pas après : une ressource demandée en début de phase est intégrée avant la validation finale. Si elle manque, la phase la livre avec un emplacement visible et la ressource inscrite au catalogue (`docs/CATALOGUE-*.md`), jamais un repli silencieux.
3. **Contrôle qualité** à chaque phase : relecture artistique (la qualité prime sur la conformité technique), contrastes, poids (scènes < 125 Ko), PC / iPhone SE / Pixel 7, `node tools/icons-audit.mjs` (0 icône inutilisée, 0 manquante), bibliothèque régénérée (`tools/graphic-library.mjs`).
4. **Rapport** : une section « Graphisme » dans chaque rapport de phase (ressources ajoutées, refusées, coût, provenance).

## Chantiers permanents
- **Ressources réelles ROB RUN (495 objets)** : chantier distinct. Aucune image du jeu sans autorisation écrite, jamais d'extraction ni de contournement, jamais de fausses images d'objets. Les illustrations originales de repli restent étiquetées comme telles.
- **Univers et héros** : scènes par univers et fonds téléphone ; une scène nouvelle par univers ou page majeure créée.
- **Discord** : chaque nouveau message d'El Zobbot est conçu avec sa vignette ou bannière et prévisualisé hors ligne.
- **Identité** : cadres, bannières, titres, saisons : prévoir le visuel de toute nouvelle récompense avec la règle elle-même.

## Budget et autorisations (inchangés)
Aucune génération, dépense ou recharge sans autorisation écrite. Solde Quest actuel : 4,8795 pollen ; solde payant : 0,18625 (jamais consommé sans accord). À chaque phase, le propriétaire reçoit **avant** de produire : la liste des ressources, le modèle, le coût estimé avec reprises, et le plafond demandé. Les générations autorisées passent par le mode Quest (`quest-plan` puis `quest-one`) et la sélection reste artistique.

## Définition de « terminé » pour une phase
Fonctionnel + sécurité + tests + **graphique intégré et relu** + CI verte.
