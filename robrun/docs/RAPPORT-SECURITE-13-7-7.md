# Rapport de sécurité 13.7.7 — SMART AUTOPILOT

Deux revues indépendantes en lecture seule (sous-agent `security-reviewer`). Jamais testé avec un vrai Discord.

## Passe 1 (corrigée dans `b5d7e63`)
- Contournement des gardes NULL de la fonction SQL d'autocorrection → corrigé (migration `20270703090000`, vérifications explicites, fenêtre de 15 min, `fix` cohérent, auteur de l'autorisation journalisé).
- Affirmation « sondage anonyme » inexacte → texte corrigé.
- Traçabilité incomplète (`AuditLog`) de `suspendAll`, `createSnapshot`, `dismissFinding`, `applyFinding`, `restoreSnapshot`/`applyPlan` → **non corrigé**, documenté.

## Passe 2 (HEAD) : 0 faille confirmée, 6 risques potentiels
| # | Risque | Décision |
| --- | --- | --- |
| 1 | Le mandat est une règle TypeScript ; la base ne l'impose pas (bot compromis → appel direct de la fonction SQL ; insertion d'une décision `autonomy` forgée) | Accepté / documenté : les gardes SQL (niveau, arrêt d'urgence, types, plafonds, vérification du salon) tiennent seules ; la confiance dans le rôle du bot est une hypothèse d'architecture. Piste : titulaire stocké dans `AutopilotSettings` et vérifié en SQL |
| 2 | Droits dérivés du cache `User.roleIds`/`inGuild` | Accepté : le bot invalide le cache à chaque événement ; piste : relecture Discord en direct |
| 3 | Le mandat suit le réglage de l'autonomie, pas les changements ultérieurs de `slotChannels` | Documenté |
| 4 | Le rattachement SQL ne vérifie pas que l'emplacement correspond à l'automatisation | Documenté ; la confidentialité est revérifiée côté TypeScript avant préparation |
| 5 | Plafonds horaire/quotidien non atomiques entre deux exécutions simultanées | Documenté ; piste : verrou advisory dans la fonction SQL |
| 6 | Fenêtre TOCTOU du mandat pendant la boucle | **Corrigé** : mandat revérifié avant chaque correction |

Recommandations traitées : `DISCORD_API_BASE_URL` limité à `https://discord.com/api` (le jeton ne part jamais ailleurs) ; caractères de contrôle/bidi retirés du rapport d'analyse. Non traités : test « chaque méthode de la liste blanche émet un GET », `applied:false` quand la configuration visée n'existe pas (`v_n = 0`), déduplication 6 h de la décision `mandate`.

Points vérifiés sans anomalie : mode fermé si acteur vide ou `ownerDiscordIds` absent ; la liste blanche de lecture ne permet aucune écriture via l'API du client ; bannières = décoration pure (https, nom en liste blanche, jamais d'écrasement d'une image).

## Mise en service (suite) : risques corrigés

- **Plafonds non atomiques** (risque 5) : corrigé par la migration additive `20270704090000_phase1377k_autofix_concurrency` : verrou advisory transactionnel dans `robrun_autopilot_autofix` (corrections sérialisées, réglages relus après le verrou). Test sous le vrai rôle `robrun_bot` : deux corrections simultanées avec plafond 1 → une seule appliquée.
- **`applied` sans changement** : la fonction répond désormais `applied:false`, raison `deja_conforme`, sans consommer le plafond.
- **Restent ouverts (non bloquants pour une mise en service en mode MONITOR/ASSIST)** : mandat non appliqué côté SQL ; rôles lus du cache `User.roleIds` par le bot ; correspondance emplacement ↔ automatisation non contrôlée par la fonction SQL ; audit hors transaction pour suspension/instantané/écartement. Recommandation : rester en `MONITOR` ou `ASSIST` tant que la validation sur Discord réel n'est pas faite.

## Durcissements finaux (mandat en base, révocation, retour arrière)

- **Mandat vérifié EN BASE** (migration `20270705090000_phase1377l_autofix_mandate_sql`, immuable) : la fonction `robrun_autopilot_autofix(text, text[])` relit, sous le verrou advisory et dans la même transaction que l'écriture, le dernier réglage d'autonomie : le titulaire doit être membre du serveur ET détenir `automation.manage` + `discord.channels.manage` (par ses rôles en cache), ou figurer dans la liste des administrateurs principaux transmise par le bot. Sinon : `mandat_invalide`, aucune écriture. **Modèle de confiance** : la liste des administrateurs principaux vient de l'environnement du bot (elle n'existe pas en base) ; un bot compromis pourrait la falsifier, comme il pourrait déjà agir par son propre rôle PostgreSQL — la confiance accordée au bot est inchangée, mais un autre client SQL sans cette liste est refusé.
- **Révocation immédiate** : couverte à deux niveaux (revérification avant chaque correction du lot dans `monitorOnce`, puis revérification en base). Tests (`phase1377g-mandate`, sous `robrun_app`/`robrun_bot` restreints) : titulaire parti du serveur, retrait d'UNE des deux permissions, liste d'administrateurs absente, arrêt d'urgence, deux corrections simultanées (une seule appliquée, plafond respecté).
- **Retour arrière** : migration `20270706090000_phase1377m_autofix_legacy_refusal` — la signature (text) de l'ancien code répond `version_incompatible` (aucune écriture) au lieu d'une erreur ; `npm run maj:verifier-retour` classe toutes les migrations que l'ancien code ne connaît pas (additive / réserve / INCOMPATIBLE) et `revenir-version.ps1` refuse si le schéma est incompatible (`-Forcer` pour passer outre). Limite : la classification est une analyse de texte SQL, à relire en cas de doute.
- **Diagnostic** : `npm run diagnostic` écrit un rapport masqué (identifiants de base, jetons, identifiants Discord, e-mails, dossiers personnels) ; les variables d'environnement ne sont listées que par NOM.

## Mise en service progressive (vagues, rapport, scripts)

- Vagues : l'activation est un choix explicite et auditée ; une automatisation hors vague est enregistrée DÉSACTIVÉE (`deferred` dans la décision d'application) ; une vague suivante ne recrée rien et conserve les réglages. Valeur `waves` validée (6 catégories connues, 422/400 sinon).
- Rapport : lecture seule (`automation.view` + `discord.channels.manage`), aucune donnée de membre ni identifiant Discord dans la version texte.
- `-VerifierSeulement` : aucune écriture (test statique des commandes interdites avant l'étape 2). `-Forcer` du retour arrière : phrase exacte, terminal interactif obligatoire, sauvegarde fraîche obligatoire.
- Limite : scripts PowerShell jamais exécutés sur un vrai Windows (tests de texte seulement).
