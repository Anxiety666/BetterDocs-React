# Vérifier le déploiement Railway après la phase 12.9.1

Je n'ai **aucun accès à votre projet Railway** (ni jetons, ni domaine) : cette liste est faite pour que vous (ou moi, si vous me donnez l'adresse publique du site) puissiez contrôler le déploiement sans rien modifier. Procédure d'installation : `docs/GUIDE-RAILWAY.md`.

## 0. Ce que la phase 12.9.1 change côté déploiement

- **Aucune migration nouvelle** depuis la phase 12.5 (dernière : `20270106120000_phase125_bot_grants_fresh_install`). Si votre base Railway a déjà reçu les migrations de la phase 12.5, **le service `migrate` n'a pas besoin d'être relancé**. S'il a été déployé avant, faites d'abord **Redeploy** de `migrate`, attendez « OK : migrations appliquées, robrun_app configuré », puis laissez `web` et `bot` se redéployer.
- **Aucune variable d'environnement nouvelle**, aucune permission nouvelle (catalogue = 45), aucune donnée modifiée.
- Pas de dossier `public/` ni de fichier image : les illustrations sont vectorielles, dans le code.
- Les Dockerfiles Railway n'ont pas changé (un test de synchronisation les garde alignés avec le `Dockerfile` principal).
- Branche suivie : `claude/robrun-phase1-infra-auth-ex6u8m` (ou la branche que vous avez choisie à l'étape 1 du guide). Chaque push reconstruit `web` et `bot` (`watchPatterns /robrun/**`).

## 1. Le bon commit est déployé

1. Railway → service `web` → **Deployments** : le dernier déploiement doit être **Active**, et son commit doit être celui attendu (le dernier commit de la branche ; la CI GitHub `verifier` et `docker` doit être verte sur ce même commit).
2. Même contrôle pour `bot`. `migrate` reste « terminé » (c'est normal : il ne se relance jamais seul).

## 2. Contrôle de fumée automatique (lecture seule, sans connexion)

Depuis `robrun/` :

```bash
npx tsx scripts/railway-smoke.ts https://<votre-domaine>
```

Il envoie seulement des requêtes GET anonymes et vérifie 17 points : santé (`{"status":"ok"}` et rien d'autre), redirection des pages privées vers la connexion, **401** des API privées (membres, classement, LIVE, automatisations), pages légales publiques, en-têtes de sécurité (CSP sans `unsafe-inline` pour les scripts, `nosniff`, pas de `X-Powered-By`), cookies `HttpOnly` + `Secure`. Il ne se connecte pas, n'écrit rien, n'affiche aucun secret. Code de sortie 1 au moindre échec. Résultat sur le serveur local de démonstration : 17/17.

Complément : `npm run doctor -- --site=https://<votre-domaine>` (lit votre configuration locale, ne montre aucun secret).

## 3. Contrôle manuel (5 minutes, avec votre compte administrateur principal)

| Contrôle | Attendu |
| --- | --- |
| `https://<domaine>/api/health` | `{"status":"ok"}` |
| Connexion avec Discord | retour sur le tableau de bord, pas de boucle de connexion |
| Admin → État du bot | « connecté » sous 90 s |
| Accueil | scène d'en-tête, « prochaine opération » si elle existe, découvertes du jour |
| `/encyclopedie`, `/strategie`, `/live`, `/academie`, `/zobium-intelligence` | chaque page s'ouvre, le menu de l'univers est actif, le bandeau illustré s'affiche |
| Un compte **sans droits financiers** (ou une fenêtre privée avec un membre ordinaire) → fiche d'un membre | aucun montant, aucun panneau « Contributions » |
| Téléphone (menu du bas, « Menu ») | barre fixe visible, pas de texte coupé, clavier virtuel OK dans l'assistant |
| Journaux `web` | pas d'erreur 500 répétée ; les lignes `cdn.discordapp.com` bloquées n'existent que dans l'environnement de test, pas en production |
| Journaux `bot` | connexion à la passerelle, commandes enregistrées |

## 4. À ne **pas** faire pendant la vérification

Pas de Wipe, pas d'envoi de messages ou de rappels réels, pas de saisie financière, pas de changement de permissions ou de configuration. Tout ce qui précède est en lecture.

## 5. Si quelque chose ne va pas

- Page blanche ou 500 : journaux `web` (message d'erreur sans secret) ; vérifier que `migrate` est « OK » et que `DATABASE_URL` du `web` est celle du rôle restreint (guide, étape 4).
- Retour arrière : Railway → `web` → déploiement précédent → **Redeploy** (aucune migration n'est à défaire : cette phase n'en contient pas).
- Limite connue : la démonstration avec faux Discord n'existe qu'en développement ; en production seul Discord réel est utilisé, donc la **connexion et la synchronisation Discord réelles** ne sont validées que par vous, sur votre serveur (voir `docs/RECETTE-DISCORD-REEL.md`).
