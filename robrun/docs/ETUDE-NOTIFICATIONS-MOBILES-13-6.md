# Étude — notifications mobiles gratuites (phase 13.6)

**Statut : étude seulement. Rien n'est implémenté, aucun service n'est contacté, aucune dépense.**

## Besoin
Prévenir un membre d'un événement qui le concerne (opération qui approche, départ collectif, rappel) sur son téléphone, sans coût et sans exposer de donnée privée.

## Existant déjà en place (gratuit, fiable)
- **Messages privés Discord** via les rappels de la phase 11 (`reminders`) : le membre reçoit déjà la notification native de Discord sur son téléphone, avec ses propres réglages. Opt-out « Ne plus recevoir », anti-spam, vérifications à chaque envoi.
- **Rappels d'opérations** publiés dans le salon choisi (phase 7/13.4).
- Le mode **En partie** (13.6) affiche l'heure du clan et des comptes à rebours, mais ne peut pas réveiller un téléphone verrouillé.

## Options étudiées
| Option | Coût | Fonctionne sur | Verdict |
| --- | --- | --- | --- |
| **MP Discord (existant)** | 0 | Android + iOS | Recommandé : déjà livré, aucune nouvelle surface. |
| **Web Push (VAPID) via la PWA** | 0 (clés VAPID générées localement ; routage par les services push d'Apple/Google/Mozilla) | Android (Chrome) ; iOS ≥ 16.4 **uniquement si la PWA est installée sur l'écran d'accueil** et le membre a accepté | Faisable, mais voir risques. |
| Notifications locales planifiées (Notification Triggers) | 0 | Non standard, abandonné par Chrome | À écarter. |
| Courriel | Dépend d'un fournisseur ; adresse non collectée | — | À écarter (donnée personnelle supplémentaire). |
| SMS / services tiers (OneSignal, Firebase…) | Gratuits limités, mais envoi de données à un tiers | — | À écarter sans accord (règle : aucune donnée envoyée à un fournisseur externe sans autorisation). |

## Ce que demanderait Web Push
1. Table d'abonnements (`endpoint`, clés `p256dh`/`auth`, `userId`) : **nouvelle migration**, droits explicites, couverture RGPD (export/effacement), purge à la déconnexion et au départ du membre.
2. Clés VAPID (secret d'environnement, jamais dans le dépôt) ; dépendance `web-push` (audit `npm audit`).
3. Envoi par le **bot** (qui a déjà la boucle de rappels), avec la même revérification de droits à chaque envoi.
4. Hôtes réseau supplémentaires à autoriser : `fcm.googleapis.com`, `web.push.apple.com`, `updates.push.services.mozilla.com` (modification de l'environnement : **accord requis**).
5. Contenu : le endpoint d'abonnement est une donnée personnelle ; la charge utile doit rester générique (« Une opération commence bientôt », jamais de titre privé ni de montant), le détail étant chargé à l'ouverture après authentification.

## Risques et limites
- Les données transitent par les services push des constructeurs (même chiffrées, ils voient l'existence et l'horaire des envois).
- iOS : pas de notification hors PWA installée ; l'autorisation est demandée par un geste explicite ; fiabilité variable.
- Un endpoint volé permet d'envoyer des notifications génériques au téléphone : l'abonnement doit être lié à l'utilisateur et supprimé sur 404/410.
- Aucune garantie de remise ; les rappels Discord restent la référence.

## Recommandation
1. **Ne rien implémenter maintenant** : les MP Discord couvrent le besoin, gratuitement.
2. Si le clan souhaite Web Push plus tard : phase dédiée avec migration additive, `PushSubscription` effaçable par RGPD, envoi par le bot, désactivé par défaut, activation par membre, charge utile générique, et **accord explicite** pour les hôtes réseau et la dépendance.
3. Entre-temps, le service worker de 13.6 ne gère **aucun** événement `push` : aucune notification ne peut être reçue.
