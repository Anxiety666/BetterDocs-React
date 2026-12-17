# Rapport phase 13.2 — ZOBIUM INTELLIGENCE 2.0

## Livré
1. **Recherche hybride** (jalon 1) : table `KnowledgeEmbedding`, `syncEmbeddings`, `hybridSearch` (lexical + sémantique, RRF), repli lexical.
2. **Second avis sémantique** du moteur à règles (le moteur reste l'unique producteur de réponses ; garde-fous intacts), modèle e5-small q8 en **processus enfant** borné (file, mémoire, cache, délai, disjoncteur, arrêt à l'inactivité). **Désactivé par défaut en production** ; repli automatique.
3. **Garde « entrée vague »**, section **« Pour aller plus loin »** (Académie, LIVE validé, outil STRATEGY), **état sémantique** dans l'administration de l'assistant.
4. **Benchmarks indépendants** n° 10 (58,9 % au premier passage) et n° 11 (73,2 %) ; résultats post-correction étiquetés non indépendants.
5. **Étude embeddings/hébergement** (`ETUDE-EMBEDDINGS-13-2.md`), préparation des **icônes** (essai de 9, outil de détourage local).

## Mesures honnêtes
Le gain sémantique est modeste : n° 10 58,9 → 64,4 %, n° 11 73,2 → 75,6 % (après resserrement du seuil, calibré sur les jeux de développement), n° 9 84 → 86 %. Un premier réglage trop permissif avait répondu à tort à une question hors périmètre ; corrigé par un seuil plus strict.

## Limites / non fait
- Pas de LLM réel ni d'envoi externe (étude uniquement ; aucune dépense).
- Contexte conversationnel Discord volontairement éphémère (préférences de jeu seulement, en mémoire) ; le site persiste déjà son contexte.
- Recommandations personnalisées, outils de calcul/comparaison, interface conversationnelle premium : les calculs/comparaisons existent déjà dans STRATEGY et le moteur ; aucune refonte de l'interface n'a été entreprise ici.
- Aucune activation en production sans votre accord (mémoire ≈ +0,6 Go à l'usage).
