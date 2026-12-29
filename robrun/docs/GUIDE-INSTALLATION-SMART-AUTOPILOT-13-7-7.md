# Installer SMART AUTOPILOT sur votre vrai serveur Discord

**Rien n'a jamais été installé ni testé sur un vrai Discord par l'agent.** Cette procédure est à suivre par vous, étape par étape, et **chaque étape d'écriture exige votre accord explicite**. Les étapes 1 à 3 sont en lecture seule.

## 0. Prérequis
- Site et bot déployés (Docker Compose, VPS ou Railway : `docs/GUIDE-RAILWAY.md`), migrations appliquées (`npm run db:migrate:safe` fait une sauvegarde avant).
- Vous êtes administrateur principal (`ADMIN_DISCORD_USER_IDS`), membre du serveur, ou détenez `automation.manage` + `discord.channels.manage` (+ `automation.advanced` pour les textes).
- Le bot El Zobbot est invité **sans le droit Administrateur**. Droits utiles : Gérer les salons (seulement pour créer des salons), Voir les salons, Envoyer des messages, Intégrer des liens, Lire l'historique. Pour les salons réservés, le bot doit lui-même voir le salon qu'il crée.
- Sauvegarde récente : `npm run backup` (voir `docs/SAUVEGARDES-ET-RESTAURATION.md`).

## 1. Analyse en lecture seule (sur votre ordinateur, avant tout)
Suivez `docs/GUIDE-ANALYSE-LECTURE-SEULE-13-7-7.md` : `npm run autopilot:analyse -- --mode=BALANCED --sortie=analyse-serveur.md`. Le rapport indique, sans rien écrire : salons réutilisés, catégories et salons qui seraient créés, automatisations par salon, fréquences, volume quotidien. **Envoyez-moi ce rapport (ou lisez-le vous-même) : c'est la base du plan personnalisé.**

## 2. Lire et personnaliser le plan
- Ouvrez `/admin/autopilot` → « Analyser mon serveur ». Choisissez le mode : Essentiel, Équilibré (recommandé) ou Complet.
- Personnalisez : exclure une automatisation, renommer un salon, utiliser un salon existant, regrouper des salons (jamais en élargissant l'accès), ajuster les fréquences. Chaque aperçu de message est affiché avec des valeurs fictives (catalogue complet : `docs/CATALOGUE-AUTOMATIONS-13-7-7.md`).
- Vérifiez le volume quotidien estimé et les avertissements de spam. Les automatisations « à décider » (rappels nominatifs) ne s'activent jamais seules.
- Le plan est **recalculé en direct** à l'application : si le serveur a changé entre-temps, l'application est refusée (409) et vous revoyez l'aperçu.

## 3. Rien n'est écrit tant que vous n'ouvrez pas l'interrupteur
Dans `/admin/serveur` (SERVER MANAGER), l'**interrupteur d'écriture** est fermé par défaut. Ne l'ouvrez qu'au moment d'appliquer, et refermez-le ensuite.

## 4. Appliquer
1. Interrupteur d'écriture ouvert.
2. `/admin/autopilot` → « Appliquer le plan sélectionné » → confirmez. Une **sauvegarde de configuration** est créée automatiquement avant toute modification.
3. Résultat : salons créés (un par un, journalisés), automatisations enregistrées. Elles sont **activées seulement** si le salon respecte la confidentialité exigée ; sinon elles restent désactivées avec la raison affichée.
4. Garanties : aucun salon existant supprimé ni modifié ; jamais de droit Administrateur ; jamais de mention collective ; seconde installation = 0 doublon.

## 5. Contrôles juste après
- Dans Discord : salons réservés invisibles pour `@everyone`, bot présent dans chaque salon.
- Sur le site : `/admin/autopilot` (état, prochaines publications), `/admin/automatisation` (aperçu et « Tester » = valeurs fictives sans mention).
- Premier envoi réel : utilisez « Exécuter maintenant » sur une seule automatisation de bilan, dans un salon réservé, et vérifiez le message.

## 6. Autonomie (facultative, désactivée par défaut)
Niveaux : **Surveillance** (détecte et journalise), **Assistance** (prépare, vous validez), **Autonomie contrôlée** (applique seulement rattacher/désactiver, types cochés, plafonds par heure/jour). Elle n'est valide que tant que l'administrateur qui l'a réglée reste membre et conserve ses droits (mandat) ; **Arrêt d'urgence** = bouton dans `/admin/autopilot`. Ne l'activez qu'après une première semaine de fonctionnement observé.

## 7. Annuler / revenir en arrière
- « Suspendre toutes les automatisations » (désactive tout, réversible).
- « Restaurer une configuration précédente » (simulation, sélection, phrase de confirmation, sauvegarde de sécurité ; ne supprime jamais de salon).
- Les salons créés ne sont jamais supprimés par l'outil : supprimez-les vous-même dans Discord si besoin.

## 8. En cas de problème
`/admin/sante`, `docs/GUIDE-DIAGNOSTIC-DISCORD-13-7-6.md`, journal des décisions dans `/admin/autopilot`.

## Parcours guidé (page Administration → SMART AUTOPILOT)

Le haut de la page propose huit étapes, du diagnostic à la surveillance permanente : 1 Diagnostic (bot connecté ?), 2 Analyse du serveur (lecture seule), 3 Recommandations (39 automatisations évaluées), 4 Aperçu des salons et publications, 5 Validation du plan (case « J'ai relu le plan »), 6 Installation, 7 Vérification du fonctionnement (« Contrôler maintenant »), 8 Surveillance permanente. L'étape à faire est mise en évidence avec son bouton ; aucun fichier de configuration à modifier. Rien n'est écrit sur Discord avant l'installation, et l'interrupteur général des écritures du SERVER MANAGER reste fermé tant que vous ne l'ouvrez pas.

## Installation progressive par vagues

À l'étape d'installation, choisissez **« Par vagues »** (recommandé) : les salons et réglages sont préparés en une seule fois, mais seules les automatisations des vagues cochées sont ACTIVÉES. Les autres restent configurées et désactivées, et s'activent plus tard par un nouveau clic (aucun salon recréé, aucun réglage écrasé). Six vagues : Technique (24 h d'observation), Informations du jeu (48 h), Opérations (48 h), Progression (48 h), Communauté (72 h), Gestion et finances (72 h). Chaque vague affiche son volume attendu (messages programmés par jour ; les alertes ne partent qu'en cas de problème, 10 par heure et par salon au plus). « Tout d'un coup » reste possible. Checklist complète : `docs/CHECKLIST-MISE-EN-SERVICE-REELLE.md` (version interactive dans la page).

## Rapport de fonctionnement après installation

Bouton « Générer le rapport » (lecture seule, `GET /api/admin/autopilot/report`, 7 jours par défaut, 30 au plus) : verdict (tout fonctionne / à surveiller / problème), première publication de chaque automatisation, erreurs regroupées par code, problèmes de permissions (bot qui ne peut pas publier, audience non autorisée, rôles manquants, salon disparu, Discord injoignable), corrections autonomes appliquées, constats ouverts et prochaines étapes. Une version texte copiable ne contient ni identifiant Discord ni secret.
