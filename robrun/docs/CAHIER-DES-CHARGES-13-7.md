# PHASE 13.7 — SMART AUTOMATION & PREMIUM GRAPHICS

> Cahier des charges officiel fourni par l'utilisateur le 23/12/2026 ; il remplace la reconstitution précédente. Texte enregistré intégralement.

Enregistre-le intégralement dans le dépôt et reprends les travaux depuis le dernier commit disponible.

Conserve tous les développements déjà réalisés et poursuis les générations en cours dans le budget autorisé.

## 1. Corrections héritées de la phase 13.6.1

- Masquer les identifiants techniques des récompenses secrètes verrouillées lorsqu'ils révèlent leur contenu.
- Ajouter une contrainte PostgreSQL sur "Squad.bannerKey".
- Vérifier la confidentialité financière des profils, cosmétiques, classements et messages.
- Corriger les tests instables sans affaiblir leurs assertions.

## 2. SMART AUTOMATION — Centre d'automatisation

Améliore le moteur existant et ses 26 automatisations préconfigurées.

Ne crée pas de deuxième moteur concurrent.

Permets de personnaliser :

- Nom et description.
- Déclencheur.
- Conditions.
- Actions.
- Fréquence.
- Horaires.
- Destinataires.
- Salon Discord.
- Modèle de message.
- Horaires silencieux.
- Priorité.
- Nombre maximal d'exécutions.
- Activation et désactivation.

Ajoute la duplication, l'archivage, la restauration et l'import/export des configurations, sans secrets.

## 3. Éditeur visuel d'automatisations

Développe une véritable interface interactive.

Elle doit permettre de construire une règle selon cette structure :

- QUAND : déclencheur.
- SI : conditions.
- ALORS : actions.
- APERÇU : résultat attendu.

Prévois :

- Mode guidé pour les débutants.
- Mode avancé.
- Conditions combinées ET/OU.
- Validation immédiate.
- Explications en français.
- Aperçu avant sauvegarde.
- Détection des configurations incompatibles.
- Modèles réutilisables.

Utilise exclusivement des déclencheurs, conditions et actions issus d'un catalogue contrôlé.

Aucune exécution de code arbitraire.

## 4. Automatisations communautaires

Développe ou améliore les automatisations pour :

- Accueil des nouveaux membres.
- Récapitulatifs quotidiens et hebdomadaires.
- Rappels d'événements communautaires.
- Disponibilités des membres.
- Suggestions de créneaux.
- Anniversaires d'ancienneté.
- Objectifs collectifs.
- Défis.
- Accomplissements.
- Progression.
- Récompenses saisonnières.
- Actualités validées du jeu.
- Rapports administratifs.
- Échéances et rappels personnels.

Les nouvelles automatisations doivent rester désactivées par défaut.

Aucune modification automatique des finances, rôles ou permissions.

## 5. Centre de notifications unifié

Crée un véritable espace de notifications sur le site.

Fonctionnalités :

- Notifications lues et non lues.
- Historique.
- Filtres par catégorie.
- Priorités.
- Préférences individuelles.
- Horaires silencieux.
- Regroupement des notifications similaires.
- Liens vers les contenus concernés.
- Marquage individuel ou global comme lu.
- Prévention des doublons.
- Badges de notifications dans la navigation.

Prépare la compatibilité avec Discord et l'architecture Web Push existante.

Aucun envoi réel sans autorisation.

## 6. Atelier de messages Discord

Développe un éditeur visuel permettant de personnaliser :

- Titre.
- Description.
- Couleur.
- Champs.
- Vignette.
- Bannière.
- Pied de page.
- Boutons autorisés.
- Variables dynamiques validées.

Ajoute :

- Aperçu en direct.
- Vérification des limites Discord.
- Détection des variables inconnues.
- Modèles professionnels, détaillés et synthétiques.
- Duplication et restauration des modèles.
- Simulation avec données fictives.
- Aperçus ordinateur et téléphone.

Utilise les vrais constructeurs de messages dans les aperçus.

Protège les mentions collectives et les données personnelles ou financières.

## 7. Assistant de configuration intelligente

Améliore l'assistant de configuration recommandée.

Il doit proposer des configurations selon :

- Taille du clan.
- Fonctionnalités disponibles.
- Préférences administratives.
- Fréquence des événements communautaires.
- Préférences de notification.

Les recommandations doivent être explicables, modifiables et soumises à confirmation.

Privilégie un moteur déterministe gratuit.

Aucun LLM payant ni dépendance obligatoire à un service externe.

## 8. Simulateur et historique

Conserve le simulateur déjà développé et améliore-le.

Il doit afficher :

- Déclencheur évalué.
- Conditions satisfaites ou non.
- Actions prévues.
- Destinataires autorisés.
- Message produit.
- Prochaines occurrences.
- Limites de fréquence.
- Doublons évités.
- Raisons d'un refus.

Ajoute un historique détaillé des exécutions, réussites, erreurs et déclenchements ignorés.

Une simulation ne doit jamais provoquer une action réelle.

## 9. Fiabilité et sécurité

Garantis :

- Idempotence.
- Protection contre les exécutions concurrentes.
- Prévention du spam.
- Limitation de débit.
- Respect des permissions au moment de l'exécution.
- Confidentialité des informations financières.
- Validation des destinations.
- Journalisation administrative.
- Arrêt automatique après erreurs répétées.
- Reprise contrôlée après interruption.
- Désactivation immédiate possible.

Teste les interruptions, redémarrages et indisponibilités externes.

## 10. GRAPHISME — Chantier permanent

Poursuis les 138 créations déjà autorisées.

Budget maximal de la phase : 2,75 pollen Quest, comparatif et reprises compris.

Aucune consommation du solde payant.

Utilise les résultats du comparatif pour sélectionner le modèle selon chaque type de ressource.

Produis et intègre notamment :

- Identité SMART AUTOMATION.
- Illustration principale de l'univers.
- Icônes de déclencheurs, conditions et actions.
- Icônes de notifications et rappels.
- Statuts d'exécution.
- Historique et simulation.
- Rapports illustrés.
- Écussons et jalons des 100 niveaux.
- Grades et distinctions.
- Trophées et médailles.
- Récompenses saisonnières.
- Catégories de l'encyclopédie.
- Bannières d'escouade.
- Cadres de profils.
- Cartes de joueurs.
- Bannières Discord.
- États vides et erreurs.
- Illustrations mobiles.

Je veux des ressources raster originales, détaillées, cohérentes et réellement intégrées.

Préserve les SVG utiles aux graphiques, diagrammes et commandes d'interface.

Ne remplace pas inutilement les créations déjà réussies.

## 11. Animations premium

Enrichis les animations existantes lorsque cela apporte une valeur réelle :

- Montée de niveau.
- Déblocage de trophée.
- Obtention d'une récompense.
- Distinction légendaire.
- Équipement d'un cosmétique.

Privilégie les transformations et effets CSS légers sur les images raster existantes.

Respecte les préférences de réduction des animations et les performances mobiles.

## 12. ROB RUN ASSETS — Priorité permanente

Maintiens le catalogue des 495 objets et la galerie de suivi.

Poursuis la recherche de nouvelles ressources authentiques dont l'utilisation est autorisée.

Cela concerne les images d'inventaire, les variantes, les équipements, les vêtements, les accessoires et les modèles 3D disponibles légalement.

Préserve le pipeline d'import, la validation des associations et la gestion des provenances.

Les 493 associations en attente et les deux ambiguïtés doivent rester clairement identifiées.

N'invente pas de ressources authentiques et ne génère pas de fausses versions des objets du jeu.

Prépare les démarches d'autorisation auprès des ayants droit par leurs canaux officiels.

## 13. Ergonomie générale

Utilise frontend-design, ui-ux-pro-max et unslop si disponibles.

Vérifie particulièrement :

- Centre d'automatisation.
- Éditeur visuel.
- Notifications.
- Atelier Discord.
- Encyclopédie.
- Inventaires.
- Progression.
- Profils.
- Collection.
- Compagnon mobile.

Interface française, claire, moderne et cohérente.

Chaque fonctionnalité doit disposer d'un véritable emplacement dans la navigation, d'états d'erreur compréhensibles et d'une présentation mobile adaptée.

## 14. Validation complète

- Tests unitaires et d'intégration.
- Tests des permissions.
- Tests sous rôles PostgreSQL restreints.
- Tests de concurrence.
- Tests de simulation sans envoi.
- Suite complète.
- Revue de sécurité indépendante.
- Build de production.
- ESLint, TypeScript et Prettier.
- Audit npm.
- axe-core.
- Accessibilité manuelle.
- Lighthouse en production locale.
- Captures PC, iPhone SE et Pixel 7.
- Régressions visuelles.
- CI GitHub verte sur le commit final.

Vérifie artistiquement les ressources et leurs emplacements réels.

Ne déclare pas une fonctionnalité livrée uniquement parce que son architecture ou sa documentation existe.

## 15. Livrables

Produis "EL-ZOBIUM-SMART-AUTOMATION-13-7.zip" avec :

- Rapport fonctionnel.
- Rapport de sécurité.
- Résultats des tests.
- Captures avant/après.
- Galerie graphique exhaustive.
- Galerie Discord.
- Exemples de configurations.
- Démonstrations du simulateur.
- Catalogue des ressources graphiques.
- Provenance des créations.
- Bilan exact des dépenses.
- Limites restantes.

Mets à jour "CLAUDE.md" et la feuille de route.

## 16. Autonomie et restrictions

Ne recommence pas les développements ou générations déjà réussis.

Ne t'arrête pas pour demander une nouvelle validation concernant les exigences explicitement autorisées dans ce cahier des charges.

Continue jusqu'à la livraison complète.

Aucun dépassement du budget, aucune recharge automatique, aucun appel LLM payant, aucun déploiement, aucun renommage, aucune action sur le vrai Discord et aucune modification du client ROB RUN.

Ne commence pas la phase 13.8 sans mon accord.
