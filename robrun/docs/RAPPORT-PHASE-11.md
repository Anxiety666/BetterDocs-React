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

## 6. Résultats finaux
(Complété après exécution — voir plus bas.)
