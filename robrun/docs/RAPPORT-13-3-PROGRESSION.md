# Rapport — phase 13.3 : EL ZOBIUM PROGRESSION

Date : 18 décembre 2026 · Branche `claude/robrun-phase1-infra-auth-ex6u8m` · aucune dépense, aucune génération payante, aucun appel LLM réel, aucune action sur le vrai Discord, aucun renommage.

## 1. Ce qui est livré (réellement développé)

| Domaine | Livré |
| --- | --- |
| Expérience et niveaux | Registre d'expérience persistant (`XpEvent`, ajout seul, attribution unique garantie par la base), niveaux 1 → 100 (le niveau 100 demande 37 285 points), chaque gain justifié par un événement identifiable, plafonds hebdomadaires, rendement décroissant, correction automatique (opération annulée, contribution invalidée, présence retirée = écriture inverse). Les niveaux ne donnent **jamais** de permission, de grade ni de rôle Discord. |
| Succès | 17 succès à paliers (Commun → Légendaire), répartis par catégories, dont des succès secrets, aucun succès fondé sur une statistique que nous n'avons pas (`docs/CATALOGUE-PROGRESSION-13-3.md`). |
| Titres | 12 titres honorifiques cosmétiques (niveau, trophée, toujours disponible), un seul équipé. |
| Défis | 10 défis (quotidien / hebdomadaire / mensuel / permanent / événement), aucune obligation quotidienne artificielle, récompense unique par période. |
| Objectifs collectifs | Étapes, records, personnalisables par l'administration ; les objectifs financiers ne modifient **jamais** la banque. |
| Saisons | Classement à part, clôture manuelle ; un Wipe ne remet jamais à zéro trophées ni niveau ; aucune saison ni remise à zéro financière automatique. |
| Profil joueur | Niveau, barre d'expérience, titre équipé, vitrine choisie par le membre, trophées récents, statistiques autorisées, prochaines récompenses (« Bientôt à portée »), historique ; fiche d'un autre membre = `profile.view` + `members.view` + choix du membre (visibilité « Clan »). |
| Espace PROGRESSION | Page `/progression` (vue d'ensemble, succès, défis, titres, objectifs collectifs, classements, historique, saisons), animations légères (respect de `prefers-reduced-motion`), célébration de montée de niveau. Aperçu discret sur l'accueil. |
| Classements | Global, saisonnier, opérations, succès, Académie, semaine ; expérience publique uniquement ; ne pénalise pas le joueur occasionnel (semaine + saison). |
| Discord | Commandes `/niveau`, `/succes`, `/defis`, `/titres`, `/objectifs` (lecture seule) ; notifications facultatives (montées de niveau, trophées clés, objectifs) **désactivées par défaut**, sans mention, sans rôle modifié. |
| Administration | `/admin/progression` : règles d'expérience, défis, objectifs, saisons, revue des attributions, alertes d'abus, correction d'une attribution, notifications, désactivation par fonctionnalité ; attribution manuelle = motif obligatoire (5–300 caractères) ; tout est journalisé. |
| Reprise historique | Facultative : simulation puis application par lot, déterministe, idempotente, réversible par compensation, jamais deux fois le même événement, indépendante du moteur financier. |
| Équilibrage | `docs/EQUILIBRAGE-PROGRESSION-13-3.md` (profils sur 7 / 30 / 90 / 365 jours). |

Aucune permission nouvelle (catalogue = 45). Migration **additive** `20270201090000_phase133_progression` (11 tables `Progression*` / `XpEvent`, droits PostgreSQL explicites, RGPD `_p133`).

## 2. Finalisation de la 13.2.4 (point 1 de la directive)

- Références visuelles : 51 images (17 pages × 3 appareils) relues une à une. Première passe : 43/51, 8 écarts examinés et **acceptés individuellement avec motif** : accueil (×2, nouvelle entrée de menu PROGRESSION), encyclopédie-armes (×3, vue Inventaire par défaut de la 13.2.4 + menu), live (×3, menu + données Steam/actualités qui varient). Aucune régression réelle. Passes suivantes : **51/51 puis 51/51 consécutives** ; `visual:verify` conforme.
- Correctif d'outil : le filtre de l'outil d'acceptation ne trouvait aucun test (format des titres Playwright) ; motif d'ancrage corrigé sans rien assouplir.
- Import graphique : stockage privé, lot atomique, réversible, protégé contre les archives malveillantes (fait et testé en 13.2.4 ; vérifié ici).

## 3. Sécurité

### Revue indépendante (sous-agent en lecture seule) — constats et traitement

| Constat | Gravité | Traitement |
| --- | --- | --- |
| Le niveau et les mesures dérivées (semaines actives, défis accomplis, objectifs aidés, titres et trophées de niveau) incluaient l'expérience des contributions : fuite financière **indirecte** vers un membre sans `contributions.view` | Moyenne | **Corrigé** : sans le droit, niveau et titres de niveau sont calculés sur l'expérience publique ; trophées et titres dérivés de l'expérience complète masqués ; classement des trophées filtré. Tests dédiés. |
| L'annonce Discord d'un niveau pouvait révéler un niveau obtenu grâce aux contributions | Moyenne | **Corrigé** : annoncé seulement s'il est atteint sans expérience financière, sinon `SKIPPED`. Test dédié. |
| La vue admin (`settings.view`) montrait règles, attributions et alertes financières | Moyenne | **Corrigé** : filtrage sans `contributions.view`. Test dédié. |
| Verrou consultatif de session sur connexion mutualisée | Faible | **Corrigé** : `pg_try_advisory_xact_lock` dans une transaction. |
| `lastSeenLevel` avancé à chaque synchronisation : la célébration pouvait ne jamais s'afficher | Fonctionnel | **Corrigé** : seul `markLevelSeen` le fait. Test dédié. |

### Contrôles supplémentaires

- Semgrep (règles locales du dépôt, `--metrics=off`) sur tout le code de progression : aucun résultat.
- Droits PostgreSQL restreints : tests `phase133-grants` (le site ne peut ni modifier ni supprimer l'historique d'expérience ; le bot n'a que SELECT + mise à jour des colonnes d'état de `ProgressionNotice`). Rejeu complet du script `01-app-role.sh` : il a aussi révélé et fait corriger quatre sur-attributions préexistantes au bot (hors progression).
- Routes : 401, 403, CSRF/origine, schéma strict, confidentialité financière, rôle retiré en cours de session, Discord indisponible (503).
- Anti-farm : plafonds hebdomadaires, rendement décroissant, quorum minimal de participants pour les opérations, contributions comptées (jamais le montant) → un membre riche n'obtient aucun avantage ; alertes d'abus explicables (aucun apprentissage automatique, aucune sanction automatique).

### Limites connues (non corrigées, assumées)

- RGPD : les identifiants d'administrateurs acteurs (`actorDiscordId`, `updatedBy`, historique des réglages) ne sont pas pseudonymisés à l'effacement du **membre acteur**.
- L'application/annulation d'un lot historique n'est pas entièrement dans une seule transaction (fenêtre étroite d'écriture concurrente).
- Notifications Discord « au plus une fois » (nonce + clé unique), sans repère de pied pour reprise après plantage entre envoi et enregistrement.
- Le salon de notification n'est pas validé en direct à l'enregistrement du réglage (il l'est à l'envoi).
- L'attribution manuelle peut viser soi-même (tracée, motif obligatoire) ; `applyHistory` n'exige pas d'avoir lancé la simulation.
- Une lecture de classement peut déclencher une synchronisation globale bornée.
- **Aucune validation avec un vrai Discord** (faux Discord de test).

## 4. Performance (base de démonstration, 45 membres, machine de développement — indicatif)

Vue d'ensemble : médiane 35 ms (max 139 ms) ; lecture seule du bot : 21 ms ; classement : 8 ms ; objectifs du clan : 8 ms ; synchronisation globale forcée de 45 membres : ≈ 0,9 s. Aucun service permanent, synchronisation paresseuse (≥ 60 s par membre, ≥ 5 min globale sous verrou). Lighthouse « production » **non exécuté** pour cette phase (mesures de développement seulement, jamais présentées comme celles de Railway).

## 5. Accessibilité et visuels

axe-core sur progression, admin-progression, accueil, profil-membre × ordinateur / iPhone SE / Pixel 7 : **0 violation** (1–2 points « à vérifier » par page). Seul l'onglet « vue d'ensemble » est couvert par axe. Captures finales dans `captures/` du ZIP.

## 6. Équilibrage

Voir `docs/EQUILIBRAGE-PROGRESSION-13-3.md` : 365 jours → occasionnel niveau 25, régulier 45, très actif 57, spécialiste opérations 48, spécialiste contributions 32 (41 % de son expérience vient des contributions, plafonnées), polyvalent 52, maximum théorique 61. Niveau 100 : ≈ 2,9 ans (maximum), 3,4 ans (très actif), 5,3 ans (régulier), 13,5 ans (occasionnel) — accessible sans être trivial.

## 7. Catalogue graphique

`docs/CATALOGUE-GRAPHIQUE-13-3.md` : visuels **vectoriels originaux provisoires** + emplacements raster finaux ; aucune génération, aucune image du jeu, aucune ressource aux droits incertains déployée.

## 8. Tests et CI

Voir la section « Résultats » du ZIP (`RESULTATS-TESTS.txt`) : suite complète, rôles PostgreSQL restreints, ESLint, Prettier, TypeScript, build, garde-fous. CI : commit `f1d5b1d` (échec corrigé : spécification de migration Discord), puis vérification de chaque commit ultérieur ; état final indiqué dans la livraison.

## 9. Limites réelles

- Synchronisation paresseuse : un membre inactif n'est recalculé qu'à sa prochaine visite ; les récompenses hebdomadaires/mensuelles d'une période passée peuvent être manquées si le membre n'est pas synchronisé pendant plus d'une période.
- Le bot lit l'état écrit par le site (lecture seule) ; les données d'Académie et les parcours lui parviennent par le registre d'expérience.
- Fonctionnalité **désactivée par défaut** ; rien n'est compté avant l'activation (`countingFrom`).
- Catalogue volontairement mesuré (17 succès à paliers, 12 titres, 10 défis) : extensible sans migration.
- `/progression` désignait déjà le calculateur STRATEGY : la commande de progression s'appelle `/niveau`. L'enrichissement de `/profil` n'est pas fait (la fiche est consultable sur le site et par `/niveau`).
- Les nouvelles pages ne sont pas dans la suite de références visuelles (état « désactivé » de peu de valeur) : capturées et vérifiées par axe séparément.
- Références visuelles « live » acceptées malgré une dérive de données Steam/actualités (aucun changement d'interface).
- Aucune validation avec un vrai serveur Discord.
