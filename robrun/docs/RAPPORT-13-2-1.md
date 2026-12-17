# Rapport phase 13.2.1 — intelligence conversationnelle avancée

## Livré (commits 94552b3 → ce commit, branche `claude/robrun-phase1-infra-auth-ex6u8m`)
- Couche LLM indépendante des fournisseurs, désactivée par défaut, réservation atomique du budget, aucun repli payant automatique, arrêt général.
- Compréhension conversationnelle, routage déterministe, outils en lecture seule, mémoire de membre (RGPD), continuité site ↔ Discord (bot sans LLM).
- Interface de chat enrichie, centre d'administration LLM (modes Économique / Équilibré / Qualité maximale / Sans IA externe).
- Rapport comparatif des fournisseurs (`RAPPORT-COMPARATIF-LLM-13-2-1.md`, documentation officielle, rien de mesuré), outillage durable des références visuelles, coûts d'icônes vérifiés (aucune génération).

## Preuves
- Suite complète : 133 fichiers, 1834 tests passés, 6 ignorés ; format, lint, typecheck (core, web, bot) OK.
- Benchmarks indépendants n° 12 et n° 13 : premiers passages publiés tels quels (n° 13 : 55,3 % moteur seul, 63,2 % orchestrateur). Non-régression n° 9–12 vérifiée.
- Revue de sécurité indépendante (agent en lecture seule) : 2 failles confirmées corrigées (« Oublier » annulé par le contexte des conversations ; plafond contourné par un prix déclaré à 0) et 1 risque corrigé (règlement en échec ne déclenche plus un second appel). Tests ajoutés.

## Limites honnêtes
- **Aucun appel réel à un fournisseur** : les résultats du fournisseur simulé ne sont PAS une performance d'IA réelle ; prix, quotas et URL à confirmer avant tout premier appel.
- Captures d'écran du chat et du panneau LLM, et suite visuelle Playwright : non refaites dans cette session.
- Risques restants (non corrigés, à décider) : limiteur par utilisateur du LLM en mémoire (non partagé entre instances) ; Cloudflare/Groq déclarés gratuits (plafonner les quotas au palier gratuit) ; préférences issues de la mémoire pouvant figurer dans les faits envoyés avec `aiPrefs` désactivé ; réponses publiées par le bot enrichies de la mémoire partagée ; bot connecté avec le rôle applicatif (séparation des droits par convention) ; réglage de dépense sans double validation ; écriture de réglages et audit hors d'une même transaction.
- Faiblesses du benchmark 13 ouvertes : références aux réponses précédentes, questions vagues, lieux/codes inexistants.
- Phase 13.3 non commencée ; aucune dépense, aucune activation en production, aucune action sur le vrai Discord.
