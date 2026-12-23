# Cahier des charges 13.7 — SMART AUTOMATION (reconstitution)

> **Statut du document.** Le texte original du cahier des charges SMART AUTOMATION n'a pu être retrouvé : une recherche exhaustive du transcript de cette session (tous les messages utilisateur) ne le contient pas. Il a sans doute été rédigé dans une autre conversation. Ce document est donc une **reconstitution** : il reprend à la lettre la liste donnée par l'utilisateur le 23/12/2026 et la complète avec le moteur existant (phases 9 à 12.6). **Dès que le texte d'origine est fourni, il remplace ce fichier ; toute exigence qui s'en écarte est corrigée.**

## Périmètre fourni (liste de l'utilisateur)
1. Éditeur visuel d'automatisations.
2. Déclencheurs, conditions et actions.
3. Centre de notifications.
4. Atelier de messages Discord.
5. Simulateur.
6. Historique des exécutions.
7. Prévention du spam et des doublons.
8. Sécurité et permissions.

## Existant à réutiliser (ne rien refaire)
- Moteur `packages/core/src/automation` : 26 automatisations par clé (`constants.ts`), modèles de style (`presets.ts`), variables sûres (`template.ts`), exécuteur idempotent (`runner.ts`, `runKey`, nonce, repère de pied), anti-spam 10 messages/salon/heure, confidentialité du salon (`audience.ts`, `waivers.ts`), « Exécuter maintenant », diagnostic Discord.
- Interface : tableau de bord, catégories, assistant « Configuration recommandée », sélecteur de modèle, aperçu et test fictifs.
- Centre de notifications existant : rappels privés (`reminders`), notifications financières, de progression, de départ.

## Exigences par module
**A. Éditeur visuel.** Vue « Quand → Si → Alors » en trois colonnes de cartes (pas de code) ; chaque carte s'ouvre en panneau ; ajout depuis un catalogue fermé ; enregistrement = route d'écriture existante (`PUT /api/admin/automation/{clé}`) ; rien n'est activé par l'éditeur seul.
**B. Déclencheurs.** Catalogue fermé : planning (quotidien, hebdomadaire, intervalle — déjà existants), événement du clan (opération publiée, départ planifié, niveau atteint, trophée), donnée de jeu (ouverture de région, actualité). Aucun déclencheur libre.
**C. Conditions.** Catalogue fermé et déterministe : plage horaire, jours, seuil d'effectif, présence d'un rôle ; aucune condition ne lit un montant ni une donnée privée.
**D. Actions.** Publier un message dans un salon choisi, avec mention explicite d'un rôle choisi ; aucune action de modération, de Wipe, de rôle, de retrait ni de sanction (règle de la phase 9 inchangée).
**E. Centre de notifications.** Page unique listant, par univers, ce que le membre reçoit, avec réglages et désactivation ; les canaux Web Push restent désactivés (architecture seulement).
**F. Atelier de messages Discord.** Édition du titre, texte (variables sûres), couleur, vignette et bannière du catalogue d'art, aperçu **construit par les vrais constructeurs** ; rien n'est envoyé à Discord.
**G. Simulateur.** Exécution à blanc sur valeurs fictives : montre message, salon cible, mentions et pourquoi une exécution serait refusée (plafond, doublon, confidentialité).
**H. Historique.** Journal des exécutions (réussie, manquée, refusée, erreur Discord classée), filtrable, rétention 90 jours, sans contenu financier ni identifiant Discord.
**I. Spam et doublons.** Clé d'exécution unique, nonce ≤ 25 caractères, repère de pied, plafond 10 messages/salon/heure, marques d'éléments déjà annoncés (`AutomationItemMark`), jamais de rattrapage avant l'activation.
**J. Sécurité et permissions.** Aucune permission nouvelle (catalogue = 45) : `automation.view`, `automation.manage`, `automation.advanced` (sensibles, jamais accordées automatiquement) ; contrôle serveur partout (`guardApi`, `requirePage`) ; écriture en CSRF + origine + débit ; audit transactionnel sans contenu ; confidentialité du salon revérifiée à chaque envoi ; faux Discord uniquement en test.

## Plan de livraison 13.7 (avancement tenu dans le rapport)
Chaque module est livré avec tests, puis réintégré dans l'interface existante. Les modules E, G et H réutilisent d'abord ce qui existe (aperçu fictif, historique d'exécution, centre de rappels) avant tout ajout.

## Questions ouvertes (à confirmer avec le texte d'origine)
- Les conditions et déclencheurs supplémentaires voulus au-delà du catalogue ci-dessus.
- Le périmètre exact du « centre de notifications » (membre ou administrateur).
