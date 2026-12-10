# Rapport — Phase 11 « Refonte UX, automatisations et amélioration d'El Zobbot »

> Aucun vrai message privé n'a été envoyé : tous les essais utilisent le **faux Discord** (`test-support/fake-discord.ts`), qui n'est **pas** une validation avec le vrai Discord.

## 1. Rappels privés aux membres jamais connectés
- **Page** `/admin/rappels` (permission `reminders.manage` + `admin.access`) : nombre de membres concernés, liste (pseudo, rôle, ancienneté, état), sélection individuelle ou « Tout sélectionner » (plafonné à 25), aperçu du MP, message personnalisable, confirmation du **nombre exact** de destinataires, historique des envois et échecs (rafraîchi toutes les 5 s), réglages d'envoi automatique.
- **Message** : embed « EL ZOBIUM — Connexion à l'espace membre », boutons 🔗 Se connecter / 📜 Conditions d'utilisation / 🔒 Politique de confidentialité (domaine configuré + pages légales existantes) et « Ne plus recevoir de rappels ». Texte personnalisé : ≤ 1200 caractères, aucune mention ni lien.
- **Exclusions automatiques** : robots (`User.isBot`, nouveau), membres déjà connectés, membres ayant refusé (`ReminderOptOut`), membres arrivés depuis moins de `graceDays` (7 par défaut), membres qui ne sont plus sur le serveur.
- **Anti-spam / anti-doublon** : index unique partiel `ReminderDelivery_one_open` (un seul envoi PENDING/SENDING par membre), verrou advisory `reminders-queue`, intervalle minimum configurable (7 j) et maximum de rappels par membre (3), plafonds 25 destinataires/envoi, 60 manuels/jour, 5 automatiques/cycle, 20 automatiques/jour, 1,5 s entre deux MP.
- **MP fermés** (403 / 50007) : échec `dm_closed`, **jamais relancé**. Bouton « Ne plus recevoir » : le membre n'est plus jamais relancé.
- **Contrôle à CHAQUE envoi par le bot** : membre toujours sur le serveur, non-robot, jamais connecté, pas de refus ; droit de l'acteur recalculé (`maxAgeSeconds: 0`) ; pour l'automatique, l'activation et son auteur sont revérifiés.
- **Automatisation désactivée par défaut**, activable seulement par un titulaire de la permission.
- **RGPD** : les tables ne référencent que `User.id` interne (jamais d'identifiant Discord ni de texte) ; l'audit ne contient pas le texte du message.
- **Permission** `reminders.manage` : sensible, jamais accordée automatiquement (catalogue : 41 permissions). Les administrateurs principaux l'ont par construction ; le rôle « Fondateur » de la démo l'a parce que la démo lui applique tout le catalogue.
- **Migration** `20261225090000_phase11_reminders` : additive (colonne `User.isBot`, 3 tables), droits explicites par rôle (`robrun_app` : réglages/envois/refus ; `robrun_bot` : lecture des réglages, mise à jour des envois, insertion des refus).

## 2. Centre d'automatisation
- Tableau de bord (actives, désactivées, messages envoyés et exécutions réussies sur 7 jours, erreurs à traiter, prochaines exécutions, état du bot).
- Catégories : 💰 Finances, 👥 Membres, ⚔️ Opérations, 🌐 Serveurs ROB RUN, 📢 Communication, ⚙️ Surveillance technique ; recherche et filtres par catégorie et par statut.
- Cartes : interrupteur (activation immédiate), salon, dernière/prochaine exécution, état ; boutons ⚡ Exécuter maintenant, 👁 Prévisualiser, 🧪 Envoyer un test, ⚙ Configurer, 📋 Historique, 🔄 Relancer les échecs ; légende qui distingue **test fictif** et **exécution réelle**. Paramètres avancés masqués par défaut. Aucune règle de permission, de confidentialité ou d'idempotence existante n'a été affaiblie.
- Les automatisations existantes ne sont pas modifiées ; aucune nouvelle automatisation n'est activée.

## 3. Bot El Zobbot
- `/aide` : commandes groupées (👤 Profil et finances des joueurs, 🏦 Banque du clan, 🌐 Renseignements sur le jeu, 🔗 Pratique), limitée aux commandes autorisées à l'utilisateur, boutons-liens directs vers le site. Couleur de marque identique à celle du site (`#c0392b`).
- Le nombre de commandes n'a pas augmenté.

## 4. Ergonomie et design (périmètre réellement traité)
- Traité : centre d'automatisation (hiérarchie, cartes, recherche, cibles tactiles ≥ 32 px, légende), page des rappels, `/aide`.
- **Non refait** : une refonte visuelle de toutes les autres pages. L'audit navigateur (18 pages, ordinateur et téléphone) confirme titre unique, aucun défilement horizontal et aucune erreur serveur ; ces pages ont déjà reçu la refonte des phases 6 et 7.1. Les points d'amélioration restants (tableau de bord par rôle, états de chargement) sont à planifier.
- **Limite** : les captures « avant » de l'existant n'ont pas été prises ; seules les captures « après » sont fournies (`docs/captures-phase-11/`).

## 5. Validation
- Essai navigateur `test-support/browser-trial-phase111.cjs` (ordinateur + téléphone iPhone 13, base de démo fraîche, faux Discord) : **16/16**. Défauts trouvés et corrigés : interrupteur de 28 px de haut sur téléphone → 32 px. Les autres échecs observés en cours de route venaient du script (attentes erronées, état résiduel de la base de démo), pas de l'application.
- Rôles parcourus : recrue, membre, admin, capitaine (aucun accès aux rappels : page et API refusées, aucune donnée exposée), fondateur (accès légitime : modèle « tout le catalogue »), propriétaire.
- Tests : `phase111-reminders` (14) et `phase111-bot` (4) ; la suite complète, le build, l'audit des dépendances, les rôles PostgreSQL restreints, la revue de sécurité et la vérification des routes dans les images Docker : voir section 6.

## 6. Revue de sécurité (sous-agent `security-reviewer`) et correctifs
0 faille de contrôle d'accès ; 3 défauts de cohérence confirmés, **tous corrigés** :
1. Sans rôle PostgreSQL dédié au bot, le bouton « Ne plus recevoir » échouait (pas d'INSERT sur `ReminderOptOut` pour `robrun_app`) → nouvelle migration additive `20261226090000_phase11_reminders_optout_grant` (INSERT seul, jamais UPDATE/DELETE).
2. `docker/postgres-init/01-app-role.sh` ne connaissait pas les trois tables (rejouer le script aurait élargi les droits) → droits explicites ajoutés, vérifiés par `app-role-script.test.ts`.
3. Audit de la mise en file sans acteur → acteur individuel renseigné (activateur pour l'automatique), refus audité avec le membre.
Risques traités : plafond quotidien vérifié dans la transaction sous verrou ; 404/rejet Discord = échec définitif ; arrêt de la planification automatique si l'activateur perd son droit (au lieu de recréer des lignes à chaque cycle) ; compteurs « jamais connectés » des automatisations excluent les robots ; le bot répond honnêtement si le membre est inconnu.
**Laissés tels quels, à décider** : `reminders.manage` seul (sans `members.view`) donne accès à la liste des membres concernés (nom, rôles, ancienneté ; jamais d'identifiant Discord) ; reprise après plantage entre l'envoi et son enregistrement = au pire un message en double après 5 min ; texte personnalisé : domaines sans schéma (`discord.gg/…`) non filtrés ; effacement RGPD et export ne couvrent pas encore les trois nouvelles tables (identifiants internes seulement, non reliables à une personne une fois la fiche supprimée).

## 7. Résultats finaux
- Format, lint, typecheck : OK. `npm run build` : OK. `npm audit --omit=dev` : 0 vulnérabilité.
- Tests, propriétaire PostgreSQL : **72 fichiers, 1205 réussis, 1 ignoré** (aucun échec).
- Tests web sous le rôle restreint `robrun_app` : tous réussis après correction d'un test défectueux (attribution des envois fictifs) ; `phase111-reminders` 19/19 sur 5 exécutions consécutives.
- **Images Docker construites localement** (Dockerfile principal, proxy de l'environnement injecté dans une copie non commitée) : `check-image-routes.sh rr-web` → les **127 routes/pages** du source (dont `/api/admin/reminders`, `/send`, `/settings`, `/preview` et `/admin/rappels`) sont présentes dans l'image, source et build ; `check-image-sources.sh rr-bot` → 163 fichiers présents (dont `reminder-loop.ts`, `reminders/`, la nouvelle migration).
- Essai navigateur : 16/16 (ordinateur, téléphone, 6 rôles).

## 8. Limites honnêtes
- **Aucune validation avec le vrai Discord** (faux Discord uniquement) ; **aucun vrai message privé envoyé**. Comportement réel des MP, du code 50007 et des limites de débit non vérifié.
- Captures « avant » non prises ; refonte visuelle limitée aux écrans listés en section 4.
- La CI GitHub (job `docker`, tests sous rôles) n'a pas été observée depuis cet environnement.
