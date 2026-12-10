# Rapport — Phases 12.1 et 12.2 : ZOBIUM INTELLIGENCE

## 1. Ce que c'est (et ce que ce n'est pas)

Un assistant **à règles** (`rules-v1`), **pas un modèle de langage** : il comprend des questions en français par analyse lexicale (intentions, budget, nombre de joueurs, portée, comparaisons, fautes de frappe par similarité), interroge l'encyclopédie existante (fiches, passages, relations) et **compose** la réponse à partir de modèles et de calculs (DPS, partage par joueur, rentabilité). Aucune API d'IA payante, aucun envoi de donnée à l'extérieur, aucun coût. L'interface et le pied des embeds Discord le disent explicitement. Aucune action n'est exécutée dans ROB RUN : mécaniques de jeu uniquement.

Réponses structurées : titre, synthèse, sections, tableaux comparatifs, **sources + fiabilité + date**, hypothèses (« budget retenu : … »), avertissements (fiche périmée, contradictions), questions de suivi, indice de confiance. Trois issues : `ANSWER`, `CLARIFY` (demande de précision), `NO_ANSWER` (« pas de réponse fiable », jamais d'invention).

## 2. Étude d'architecture hybride

| Brique | État | Décision |
| --- | --- | --- |
| Recherche plein texte PostgreSQL + trigrammes (existant, phase 12) | utilisée | suffisante pour 1 532 passages / 325 relations ; rapide, gratuite |
| Relations entre fiches | utilisée | croisement arme ↔ braquage ↔ clé |
| Composition par règles/gabarits | utilisée | explicable, testable, déterministe |
| Recherche sémantique (pgvector + modèle d'embeddings local) | **évaluée, non activée** | demande une extension PostgreSQL et un modèle ; gain incertain sur un corpus de cette taille ; à revoir si le corpus ×10 |
| LLM + RAG | **non activé** | l'interface `AnswerProvider` (`provider.ts`) permet de brancher plus tard un fournisseur qui reçoit un `RagContext` (passages cités) ; `usesLanguageModel` resterait affiché ; **aucun coût sans votre accord** |

## 3. Livré

- **Moteur** (`packages/core/src/assistant`) : parse, calc, engine, conversations, suggestions, commandes Discord partagées (`commands.ts`), approfondissement (`deepen.ts`).
- **Site** : page « ZOBIUM INTELLIGENCE » (menu Aide, droit `wiki.view`), suggestions, conversation avec contexte temporaire (budget conservé d'une question à l'autre), copier, nouvelle conversation, historique personnel **configurable** (désactivable, conservation 90 jours, 50 conversations), suppression d'une ou de toutes les conversations, signalement d'une réponse incorrecte, panneau de relecture des signalements dans `/admin/encyclopedie` (droit `wiki.edit`).
- **Discord** : 17 commandes (`/question /guide /item /cle /arme /comparer /braquage /loot /rentabilite /vehicule /base /recherche /carte /astuce /debutant /police /prison`), autocomplétion (≤ 25 choix, ≤ 100 caractères), réponses éphémères par défaut, pagination, « Approfondir », « Voir la fiche complète », partage volontaire (seulement si l'administrateur a autorisé la publication), questions suivantes en boutons, contexte propre à chaque utilisateur (en mémoire, 15 min), boutons réservés à l'auteur, droits revérifiés à chaque clic, message d'expiration. `/aide` mise à jour.
- **Données** : tables `Assistant*` (migration additive `20261229090000_phase121_assistant`, droits explicites `robrun_app`, aucun pour le bot), export et effacement RGPD (`robrun_privacy_anonymize_p12`), purge à 90 jours. Aucune permission nouvelle (réutilise `wiki.view`/`wiki.edit`).
- **Initialisation de production sans SQL** : `npm run wiki:import` (MetaForge puis contenu rédigé, idempotent, ne détruit rien, corrections manuelles préservées ; `-- --hors-ligne` = contenu rédigé seul) ou bouton d'import de `/admin/encyclopedie` (`wiki.manage`).
- **Enrichissement 12.2** : +27 astuces avancées reformulées en français (noms anglais conservés) à partir des textes du jeu sourcés, + guide « Stratégies selon votre profil » (expérience, équipe, budget, moment du Wipe). Une seule famille de sources → fiabilité « à confirmer », aucun chiffre ajouté.

## 4. Tests

Nouveaux : `assistant` (18), `phase121-assistant-data` (8), web `phase121-assistant` (8), Discord `phase121-discord` (9). Tests existants adaptés légitimement au catalogue (15 → 32 commandes ; `/aide` : 27 et 24 commandes masquées selon le rôle) — aucun test supprimé ni affaibli. Résultat de la validation complète : voir §6.

## 5. Limites honnêtes

- Compréhension lexicale : une formulation très éloignée du vocabulaire du jeu donnera « précision demandée » ou « pas de réponse fiable ».
- Qualité = qualité des fiches : sans donnée structurée (dégâts, prix), pas de calcul.
- Le bouton « Partager » publie via un message de suivi d'une réponse éphémère : comportement **non validé sur un vrai Discord** (le faux Discord ne remplace pas un test réel).
- Contexte Discord en mémoire : perdu au redémarrage du bot (message d'expiration affiché).
- Les 619 fiches MetaForge ne peuvent être importées qu'avec accès réseau (production) ; en test, seules les fiches rédigées sont importées.

## 7. Phase 12.2 — compléments (livrés)

- **Automatisation « Astuce ROB RUN du jour »** (`game_daily_tip`, groupe jeu, **désactivée par défaut**) : salon, heure, fréquence (1/2/3/7 jours), catégorie, difficulté, titre/couleur/présentation, aperçu, test fictif, exécution réelle immédiate, historique ; pas de répétition tant que toutes les astuces publiées du cycle n'ont pas été utilisées (`AutomationItemMark`).
- **Administration de ZOBIUM INTELLIGENCE** (`/admin/encyclopedie`) : activation site/Discord séparée, limites par minute et par jour et par membre, statistiques 7/30 jours (volume, sans réponse fiable, latence moyenne et p95, sujets), questions sans réponse, couverture par catégorie, relecture des signalements, test manuel avec sources. Journal `AssistantQuestionLog` **sans identifiant de membre** ; texte de la question conservé 30 jours seulement si l'assistant n'a pas pu répondre (secrets/identifiants masqués). Réglages `wiki.manage`, lecture `wiki.edit`, audités (noms de champs seulement). Migration additive `20261230090000_phase122_assistant_admin`.
- **Confidentialité et sécurité** (`guard.ts`) : refus des tentatives d'injection, des demandes de données privées du clan, d'actions (finances, rôles, Wipe), de triche, de contenu non publié ; limitation de débit sur site et Discord ; conversations isolées par utilisateur ; aucune donnée envoyée à l'extérieur.
- **Contenu** : 443 descriptions d'objets traduites en français (noms anglais conservés, texte d'origine conservé sous la traduction) ; tolérance aux fautes de frappe (`typos.ts`).
- **Interface** : captures ordinateur et téléphone dans `docs/captures-phase-12-2/` (réponse avec budget, tableau, liens entre fiches, sources, suggestions ; panneau d'administration ; test manuel). Les sources en double d'une même fiche ne sont plus répétées.

### Benchmark de pertinence (`npm run assistant:benchmark`, données réelles, 165 questions)
Mesure finale : **98,2 % de réponses correctes** (162/165), **1,8 % fausses**, pertinence des sources 99,2 %, tenue du contexte 100 % (37/37), questions sans réponse bien traitées 93,8 % (30/32), latence moyenne ≈ 125–150 ms, p95 ≈ 500 ms. **Lecture honnête** : le jeu de 115 questions a servi au réglage (optimiste). Premières mesures non ajustées : jeu de validation 1 = 83,3 % (30 q.), jeu de validation 2 = 75,0 % (20 q.) ; les corrections ciblées qui ont suivi les rendent non indépendants. Échecs restants publiés : prix du Wipe (répond au lieu de dire qu'il ne sait pas), « trésor caché du Grand Hôtel » (répond par les guides du lieu), « sortir de prison » (aucun guide). Détail : `docs/BENCHMARK-ASSISTANT.md`.

### Limites supplémentaires
- Autres sites internationaux non re-explorés par l'application (seuls `metaforge.app` et `api.steampowered.com` sont joignables) ; pas de recoupement nouveau sur les clés ni sur les braquages au-delà du contenu existant ; aucun chiffre inventé.
- Capacité réelle d'un vrai Discord non validée ; l'assistant reste un moteur à règles, pas un modèle de langage.
- Phase 12.3 non commencée (attente de votre accord).

### Revue de sécurité indépendante (12.2)
Aucune faille confirmée. Trois risques potentiels signalés, deux corrigés : texte des questions refusées par le garde-fou jamais conservé + nettoyage renforcé (e-mails, secrets, chaînes longues) ; purge à 30 jours aussi à la lecture des statistiques. Restent documentés : garde-fou par motifs (sans fuite possible, moteur sans accès aux données du clan), cache des réglages 5 s par instance, compteur Discord clé par identifiant Discord (éphémère).
