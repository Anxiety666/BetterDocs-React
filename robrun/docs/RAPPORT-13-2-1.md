# Rapport final — phase 13.2.1 (intelligence conversationnelle avancée)

Branche `claude/robrun-phase1-infra-auth-ex6u8m`, aucune PR. CI verte sur 2dd20a8 (verifier + docker, le second job n'avait pas besoin d'être relancé : aucune annulation, simple durée). Aucune dépense, aucun appel à un fournisseur, aucune activation en production, aucune action sur le vrai Discord.

## 1. Fonctionnalités réellement opérationnelles (testées, sans fournisseur réel)
- **Couche LLM** (`packages/core/src/llm`) : passerelle indépendante des fournisseurs, 7 préréglages, réservation atomique du budget sous verrou PostgreSQL, règlement, disjoncteur, arrêt général persistant, cache réservé aux réponses publiques impersonnelles, masquage des données (≠ anonymat). **Désactivée par défaut** : sans `LLM_ENABLED=on` + clé en secret + réglage du site, aucun appel n'est possible.
- **Routage** déterministe d'abord (règles, recherche documentaire, calculateurs, clarification) ; le LLM n'intervient que sur des faits déjà sélectionnés, sortie vérifiée (JSON strict, nombres et sources contrôlés).
- **Mémoire de membre** : activée par défaut mais désactivable, envoi au fournisseur et copie Discord en opt-in, « Oublier » effectif (purge aussi le contexte des conversations), export/effacement RGPD ; continuité site ↔ Discord (le bot ne lit la copie que si le membre l'a autorisée, il n'appelle pas de LLM).
- **Outils lecture seule** : calcul de coût, équipement, composition, recommandation Académie, comparaisons ; lien « Préparer une opération » (droit `events.create`, formulaire prérempli, rien n'est enregistré).
- **Administration** (`/admin/encyclopedie`, `wiki.manage` ET `settings.manage`, vérification en direct) : modes Économique / Équilibré / Qualité maximale / Sans IA externe, quotas, budgets, coûts estimés, arrêt général.
- **Outillage** : références visuelles durables (`visual:verify|review|accept`), manifeste des icônes de jeu.

## 2. Comparatif des fournisseurs (`RAPPORT-COMPARATIF-LLM-13-2-1.md`)
Documentation officielle lue le 17/12/2026 : Cloudflare (10 000 neurons/jour, dépassement = erreurs), Groq (10 req/min, 100 req/jour), Gemini (palier gratuit : réutilisation des données ; zone EEE payante seulement), Mistral (mode gratuit = HTTP 402), Cerebras (essai 5 $ / 30 jours), OpenRouter (:free 50/jour). **Rien n'a été mesuré** : aucune latence ni qualité réelle ; prix, quotas et URL à confirmer avant tout premier appel.

## 3. Interface conversationnelle
Panneau de mémoire (réglages, « Oublier »), recherche et renommage des conversations, badge d'itinéraire, « J'ai compris : … », liens d'outils, sources, signalement d'erreur, libellé honnête (fournisseur simulé signalé, modèle cité seulement s'il est réel). Captures d'écran **non refaites** dans cette session (pas de serveur de démonstration lancé) ; build de production OK.

## 4. Performances (mesures locales, sans fournisseur)
Moteur + orchestrateur : 38 questions en ≈ 22 s de bout en bout, base de test incluse (≈ 0,6 s/question, démarrage compris). Suite complète : 133 fichiers, 1834 tests verts, 6 ignorés, ≈ 6 min. **Aucune latence de fournisseur réel mesurée.**

## 5. Sécurité
- Revue indépendante (agent lecture seule) : 2 failles confirmées **corrigées** avec tests de non-régression : (a) « Oublier » annulé par le contexte des conversations — test sur plusieurs tours après l'oubli ; (b) plafond contourné par un prix à 0 — test sous 25 requêtes simultanées, magasins mémoire ET PostgreSQL. Risque corrigé : une panne de base au règlement ne provoque plus un second appel.
- **Tarif inconnu ≠ gratuit** : un fournisseur payant sans tarif complet est ignoré ; un fournisseur « gratuit » est plafonné à son palier gratuit documenté (test : 130 requêtes simultanées → 100 acceptées).
- Cloisonnement inter-membres, clés jamais lues par l'interface (booléen `keyPresent`), hôte exact https sans redirection, aucun `dangerouslySetInnerHTML`.
- Garde de confidentialité élargie (conversations d'autres membres, rôles d'administration).
- **Risques restants (non corrigés)** : limiteur LLM par utilisateur en mémoire (non partagé entre instances) ; préférences issues de la mémoire pouvant figurer dans des faits envoyés quand `aiPrefs` est désactivé ; réponses publiées par le bot enrichies de la mémoire partagée ; bot connecté avec le rôle applicatif (séparation par convention) ; réglage de dépense sans double validation ; réglages et audit hors d'une même transaction ; requête en vol pendant « Oublier » (fenêtre minime).

## 6. Benchmarks indépendants
n° 12 : premier passage 54,3 % (conservé). n° 13 (écrit après la couche conversationnelle) : **55,3 % moteur seul, 63,2 % orchestrateur** au premier passage, publié tel quel ; 68,4 % après la seule correction de confidentialité (NON indépendant). Non-régression n° 9–12 vérifiée (86,0 / 61,6 / 75,6 / 100 %). Ces chiffres ne mesurent **ni une IA réelle ni le fournisseur simulé**.

## 7. Ce qui manque encore
- Aucun appel ni mesure avec un vrai fournisseur ; validation de qualité LLM réelle impossible sans clé et accord de dépense.
- Faiblesses du moteur : références (« version suivante », « le deuxième »), questions vagues (« C'est rentable ? »), lieux/codes inexistants ; jeu n° 14 à écrire pour mesurer toute correction.
- Note positive (« utile ») : non faite (nécessite une migration) ; captures d'écran du chat et du panneau LLM ; suite visuelle Playwright non rejouée ; limiteur partagé en base ; double validation des dépenses.
- Phase 13.3 non commencée.

## 8. Bibliothèque de 158 icônes raster
Conservée : manifeste (`game-icons.manifest.json`, vide), composant `GameIcon` (n'affiche rien tant qu'une icône n'est pas au manifeste), coûts vérifiés (`ICONES-COUTS-VERIFIES-13-2-1.md` : feuilles 2×2 de 2000×2000 ≈ 2,25 pollen pour 158 icônes). **Aucune génération** : elle exige une nouvelle autorisation de dépense.

## Complément de livraison (commits 22 à 25)
- **Sécurité** : limiteur par membre partagé via PostgreSQL ; séparation technique des droits du bot (fermée sans rôle `robrun_bot`) ; test de panne de base après une réponse déjà facturée ; changements de plafonds, tarifs et activation payante réservés à un administrateur principal avec phrase de confirmation, audités dans la même transaction. Détail : `docs/RAPPORT-SECURITE-13-2-1.md`.
- **Qualité conversationnelle** : benchmark n°14 (premier passage 43,1 % moteur seul, 54,9 % orchestrateur, publié avant correction) ; corrections génériques ensuite → 62,7 % **non indépendant** (voir `docs/BENCHMARK-VALIDATION-14.md`, jeu n°15 à écrire). Bouton « Réponse utile » (migration additive `20270119090000`), synthèse admin des retours sans apprentissage automatique.
- **Comparatif des fournisseurs et configurations A/B/C** : `docs/COMPARATIF-IA-CONFIGURATIONS-13-2-1.md`.
- **Interface** : 12 scénarios × 3 appareils capturés par `tools/capture-assistant.mjs` (fournisseur simulé, données fictives). Références visuelles régénérées sur un état reproductible (`tools/visual/PROCEDURE.md`, `REFERENCES-JOURNAL.md`).
- **Icônes** : explication de l'écart 1,14 → 2,25 pollen et planche d'essai de neuf icônes préparée, **aucune génération** (`docs/ICONES-EXPLICATION-COUTS-ET-PLANCHE-ESSAI.md`).
- **Validation** : suite complète 136 fichiers passés + 2 ignorés, 1 852 tests passés, 9 ignorés (commit 24) ; Prettier, ESLint, `tsc` (3 paquets) et `npm run build` OK.
- **Limites** : aucun appel réel à un fournisseur ; qualité du français et latence réelles inconnues ; deux passages visuels complets consécutifs à 51/51 non démontrés après les dernières gardes ; captures mobiles pleine page avec barre fixe visible au milieu (artefact de capture).
