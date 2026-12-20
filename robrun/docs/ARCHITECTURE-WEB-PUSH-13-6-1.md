# Architecture Web Push — phase 13.6.1 (désactivée par défaut)

**Statut : architecture et garde-fous seulement. Aucun abonnement n'est stocké, aucun envoi n'existe, le service worker ne gère aucun
événement `push`, aucun hôte réseau n'est ouvert.** L'étude de départ est `ETUDE-NOTIFICATIONS-MOBILES-13-6.md`.

## Ce qui est livré
- `packages/core/src/push/policy.ts` : interrupteur `WEB_PUSH=on` (seule la valeur exacte active ; absent = désactivé), liste des
  services de remise reconnus (`fcm.googleapis.com`, `web.push.apple.com`, `updates.push.services.mozilla.com`), contrôle d'endpoint
  (https, sans identifiants/port/fragment, hôte exact : anti-SSRF), charges utiles **génériques** (jamais de titre, nom, montant, identifiant).
- Test `phase1361-push-architecture` (interrupteur, 9 endpoints refusés, charge utile sans donnée).

## Ce qui reste à faire pour l'activer (phase dédiée, accord requis)
1. Migration additive `PushSubscription` (userId, endpoint, p256dh, auth, créé le) : droits explicites, cascade RGPD (export, effacement), purge à la
   déconnexion, au départ du membre et sur réponse 404/410 du service de remise.
2. Clés VAPID en secrets d'environnement ; dépendance `web-push` (audit).
3. Envoi par le **bot** (boucle des rappels), avec la revérification de droits à chaque envoi ; opt-in par membre, geste explicite.
4. Hôtes réseau de remise à ouvrir : accord explicite de l'utilisateur (donnée transmise à Apple/Google/Mozilla).
5. Service worker : événement `push` qui n'affiche que la charge générique ; `notificationclick` vers `/en-partie` (authentification requise).
6. Cloisonnement financier : aucun contenu financier ni titre privé dans la charge ; le détail est chargé après connexion.

Les messages privés Discord (phase 11) restent la voie de notification de référence.
