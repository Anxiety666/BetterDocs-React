# Rapport — Phase 12.3 : ZOBIUM STRATEGY

## Livré
- **Stabilisation** : tableau d'armes lisible sur téléphone (première colonne figée, indication de défilement) ; commandes Discord et saisie assistée vérifiées par tests avec faux Discord ; échecs f01 et h11 traités comme lacunes connues documentées (réponse honnête), h18 corrigé (fiches « prison » et « années de peine » désormais sourcées ; même correction pour la police).
- **Benchmark** (base de démonstration, 649 fiches publiées) : 221 réponses mesurées, **97,3 % correctes** (215/221), 1,8 % incorrectes, temps moyen 142 ms, p95 541 ms. Jeu inédit de 56 questions (validation 3), **premier passage 76,8 % avant toute adaptation** (`BENCHMARK-PREMIER-PASSAGE-12-3.md`), 89,3 % après corrections (donc non indépendant). Échecs restants publiés dans `BENCHMARK-ASSISTANT.md` (w11, w12, w13, w28, w42, w54) : comparaison de deux braquages nommés, armure/sac, question en anglais, hors-sujet « pizza », recrutement de clan.
- **ZOBIUM STRATEGY** (`/strategie`) : armes (multi-sélection, budget, type, DPS théorique et soutenu, valeur par 1 000 $, recommandations par style, statistiques manquantes listées, graphiques), véhicules, rentabilité (jusqu'à 6 activités, répartition exacte), braquage (checklist, budget, butin, rôles, avertissements, guides, brouillon d'opération), équipement (partage par lien + navigateur), progression, début de Wipe (simulation pédagogique), annuaire des lieux (nuage de points en unités MetaForge, sans fond de carte ni coordonnée inventée).
- **Discord** : `/equipement`, `/progression` (34 commandes au total), liens vers l'onglet du site dans les réponses de l'assistant, `/aide` mis à jour.
- **Départ collectif `/wipe`** : voir `RAPPORT-DEPART-COLLECTIF-12-3.md`.

## Vérifications
- Tests : calculateurs (12, arithmétique exacte), commandes Discord (7), départs (+2 depuis la revue), comptes de commandes mis à jour 32→34 (même force). Essai navigateur sur base de démonstration avec rôle restreint `robrun_app` : 8 onglets, ordinateur et téléphone, aucun débordement horizontal ; captures dans `docs/captures-phase-12-3/`.
- Revue de sécurité indépendante (`security-reviewer`) : aucun chemin vers un Wipe financier, aucune écriture automatique côté STRATEGY. **Faille confirmée (corrigée)** : un départ restait `SCHEDULED` si son opération était annulée par la route générique, bloquant toute nouvelle planification → `retirePast` clôt ces départs et `cancelDeparture` répare le statut (tests). Risques restants : `/wipe` planifier/modifier exige le rôle PostgreSQL `robrun_app` pour le bot (pas `robrun_bot`) ; le rôle à notifier n'est pas recontrôlé au PATCH (recontrôlé à l'envoi) ; mise à jour non atomique en cas d'erreur de version.

## Limites
- Aucun essai avec un vrai Discord ; performances des armes limitées aux champs publiés (pas de précision, recul ni munitions) ; coût de réparation et vitesse des véhicules non documentés ; pas de carte interactive (aucune source autorisée).
