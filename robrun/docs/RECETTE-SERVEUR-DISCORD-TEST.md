# Recette sur un serveur Discord de TEST (sans toucher au serveur principal)

But : exécuter le **vrai** bot et la **vraie** connexion Discord sur un serveur que vous créez pour l'occasion. Le serveur principal et son bot ne sont jamais concernés.
Le flux OAuth2 réel et le bot réel n'ont **jamais** été exécutés avec de vrais identifiants : cette recette est la première occasion de le faire. Ne prétendez pas le contraire dans vos notes.

## 1. Préparer côté Discord (15 minutes, une seule fois)

1. **Créer un serveur** « EL ZOBIUM TEST » (bouton « + » de Discord → « Créer le mien »). Il doit être **vide** et **ne contenir que vous** (et, si vous voulez, un ou deux comptes de test).
2. **Mode développeur** : Paramètres Discord → Avancés → Mode développeur. Clic droit sur le serveur → « Copier l'identifiant du serveur » ; clic droit sur votre pseudo → « Copier l'identifiant de l'utilisateur ».
3. **Seconde application (recommandé)** : portail développeur Discord → « New Application » → « EL ZOBIUM TEST ». Ainsi le bot de test est un autre bot que celui de production, invité seulement sur le serveur de test.
   - **OAuth2 → Redirects** : ajoutez exactement `http://localhost:3000/api/auth/callback`.
   - **Bot** : « Reset Token » (à copier une seule fois), activez **Server Members Intent**.
   - **Invitation** : `https://discord.com/oauth2/authorize?client_id=<ID de l'application de test>&scope=bot%20applications.commands&permissions=0` — **jamais Administrateur**. Puis, dans votre serveur de test, donnez au rôle du bot « Voir les salons », « Envoyer des messages » et « Intégrer des liens » seulement sur les salons de test.
4. **Créer les rôles du serveur de test** : « Équipier », « Recrue », « Capitaine », « Officier », « Fondateur » (peu importe leurs couleurs). Le rôle du bot doit être **au-dessus** des rôles à observer. Créez quelques salons : `#annonces`, `#finances` (visible par Officier seulement), `#operations`.

## 2. Préparer le fichier `.env.recette` (sur votre ordinateur)

`recette.cmd` → **4** crée `.env.recette` à partir du modèle `recette.env.exemple` la première fois, puis s'arrête pour que vous le remplissiez avec le Bloc-notes :

| Variable | Où la trouver |
| --- | --- |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Portail → OAuth2 de **l'application de test** |
| `DISCORD_BOT_TOKEN` | Portail → Bot (jeton du bot **de test**) |
| `DISCORD_GUILD_ID` | Identifiant du serveur **de test** |
| `ADMIN_DISCORD_USER_IDS` | Votre identifiant utilisateur (administrateur principal du **site de test** uniquement) |
| `SESSION_SECRET` | Une phrase aléatoire de 32 caractères ou plus, propre à la recette |

Ne collez jamais ces valeurs dans un chat, un ticket ou le dépôt (`.env.*` est ignoré par Git).

## 3. Les garde-fous de `recette.cmd` option 4

Avant de démarrer quoi que ce soit, le script :

- refuse si `DISCORD_GUILD_ID` de `.env.recette` est **le même** que celui de votre `.env` principal ;
- refuse si le jeton du bot est le même que celui de votre `.env` (sauf option explicite) ;
- vous demande de **retaper les 4 derniers chiffres** du serveur de test ;
- n'utilise que la base **de recette** (port 5442, nom contenant « test », jamais `robrun`) ;
- ne définit **aucune** adresse de faux Discord : c'est le vrai Discord, mais seulement celui de votre serveur de test ;
- désactive les modèles de langage (`LLM_ENABLED=off`).

Le bot démarre ensuite avec le site ; les journaux sont dans `recette-logs/bot.log` et `recette-logs/site.log`.

## 4. Premiers contrôles

| # | Test | Attendu |
| --- | --- | --- |
| 1 | Ouvrir `http://localhost:3000`, se connecter | Retour sur le tableau de bord ; en tant qu'administrateur principal, toutes les pages |
| 2 | `/admin/bot` | Bot « connecté », dernier signal de vie récent |
| 3 | Dans Discord (serveur de test), `/aide` | Réponse **privée**, limitée à ce que vos rôles permettent |
| 4 | `/admin/permissions` : accorder `wiki.view` au rôle « Équipier », puis se connecter avec un compte de test « Équipier » | Accès à l'encyclopédie en moins d'une minute |
| 5 | Retirer le rôle à ce compte, recharger | Accès retiré (10 s pour les droits sensibles) |
| 6 | `/admin/automatisation` : choisir `#annonces` pour une automatisation, **Tester** | Message d'exemple fictif dans `#annonces` seulement |
| 7 | Même automatisation : **Exécuter maintenant** | Le site demande une confirmation ; le message réel apparaît dans le salon de test |
| 8 | `/admin/automatisation` : choisir `#finances` visible de tous | Avertissement ; mode anonymisé par défaut pour le contenu sensible |

Le reste : `docs/RECETTE-DISCORD-REEL.md` (étapes 1 à 6 et fiche des 26 automatisations, rôle 🟡 = serveur de test) et le guide interactif.

## 5. Envois réels en ligne de commande (facultatif)

```
set DATABASE_URL=postgresql://robrun:recette_locale_seulement@localhost:5442/robrun_recette_test
set DISCORD_GUILD_ID=<serveur de test>
set DISCORD_BOT_TOKEN=<jeton du bot de test>
set RECETTE_AUTORISE_ENVOI=OUI
npm run recette:automatisations -- tester finance_daily --envoyer
```

Le script refuse le serveur du `.env` principal, un salon non choisi dans le site et toute confirmation incomplète. Voir `docs/GUIDE-RECETTE.md` §5.

## 6. Ce qu'il ne faut jamais faire

Inviter le bot de test sur le serveur principal · réutiliser le jeton de production · activer une automatisation sur un salon réel de membres · lancer un Wipe · restaurer une sauvegarde sur la production.

## 7. Nettoyage

`recette.cmd` → **6** arrête le site et le bot. Pour repartir de zéro : supprimez le serveur de test dans Discord, et la base de recette est recréée avec l'option « démonstration » (ou `--reinitialiser` en mode test). Vous pouvez régénérer le jeton du bot de test à tout moment (« Reset Token »).
