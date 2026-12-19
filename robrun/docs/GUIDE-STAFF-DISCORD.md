# Guide du staff — site et bot (à copier-coller dans Discord)

Chaque bloc « MESSAGE n » ci-dessous fait moins de 2 000 caractères (limite de Discord) : collez-les un par un, dans l'ordre. La mise en forme utilise le markdown de Discord.

Les noms « EL ZOBIUM » et « El Zobbot » sont provisoires : remplacez-les si la marque change.

---

## MESSAGE 1 — Présentation

```
# 📘 GUIDE DU STAFF — Site & El Zobbot

Ce guide explique comment utiliser **le site privé du clan** et **le bot El Zobbot**.

## 🧭 À retenir en 30 secondes
> • Le site et le bot affichent **uniquement ce que vos droits permettent**. Si une page ou une commande n'apparaît pas, c'est que votre rôle n'a pas le droit correspondant.
> • Vos droits viennent de **vos rôles Discord** et sont revérifiés **à chaque action**. Pas besoin de se reconnecter.
> • Les montants sont de **l'argent virtuel du jeu**, jamais de l'argent réel.
> • Toute action qui écrit (argent, annulation, annonce…) demande **un aperçu puis une confirmation**.
> • Le bot ne donne **jamais** de rôle Discord et ne fait **rien dans le jeu**.
```

---

## MESSAGE 2 — Se connecter au site

```
## 🔐 1. Se connecter au site
1️⃣ Tapez **/site** dans Discord : le bot vous donne le lien privé.
2️⃣ Cliquez sur **Se connecter avec Discord** et acceptez (lecture de votre identité et de votre appartenance au serveur uniquement).
3️⃣ Vous arrivez sur le **Tableau de bord**.

**Bon à savoir**
• Vous avez quitté le serveur ? Vos sessions sont coupées automatiquement.
• Un rôle vous a été retiré ? L'accès disparaît à la prochaine action (60 s au plus, 10 s pour les pages sensibles).
• Si Discord est injoignable, le site **refuse** l'accès par prudence : réessayez dans une minute.
• Sur téléphone : barre d'onglets en bas + bouton **Menu**. Sur ordinateur : **Ctrl/⌘ + K** ouvre la recherche rapide.
```

---

## MESSAGE 3 — Les pages du site (membres)

```
## 🗺️ 2. Les pages du site (selon vos droits)
**🏠 Accueil**
• **Tableau de bord** : votre QG, annonces, prochaines opérations
• **Membres** : annuaire et fiches de joueur
• **COMMAND CENTER** / **Opérations** : calendrier, inscriptions, escouades, briefings
• **Annonces**

**🧠 Explorer**
• **Encyclopédie ROB RUN**, **ZOBIUM LIVE** (mises à jour validées), **Renseignements** (serveurs, Steam)
• **ZOBIUM ACADEMY** : parcours et quiz

**🎯 Préparer**
• **ZOBIUM STRATEGY** : armes, rentabilité, braquages, équipement
• **ZOBIUM INTELLIGENCE** : assistant de questions
• **PROGRESSION** : niveaux, trophées, défis, objectifs

**💰 Clan et finances**
• **Classement de rentabilité**, **Finances du clan**, **Banque**, **Corrections**, **Sessions de jeu**

**👤 Compte et aide** : **Mon profil**, **Atelier d'identité**, **Aide et guide**
```

---

## MESSAGE 4 — Commandes du bot (tout le monde)

```
## 🤖 3. Les commandes du bot
Tapez **/aide** : elle liste **uniquement** les commandes que vous pouvez utiliser. Les réponses sont **privées** par défaut ; l'option **publier** les poste dans le salon quand elle existe.

**📚 Questions et jeu (lecture seule)**
`/question` poser une question libre · `/guide` · `/item` · `/cle` · `/arme` · `/comparer` · `/vehicule`
`/braquage` · `/loot` · `/rentabilite` · `/carte` · `/base` · `/recherche` · `/astuce` · `/debutant` · `/police` · `/prison`

**🎯 Stratégie**
`/equipement budget:… style:…` · `/progression objectifs:AK-47, Sniper`

**🌐 Infos du jeu**
`/serveurs` · `/joueurs` · `/actualites`

**🏆 Progression**
`/niveau` · `/succes` · `/defis` · `/titres` · `/objectifs`

**🔗 Divers** : `/site` · `/aide`
```

---

## MESSAGE 5 — Commandes financières

```
## 💰 4. Commandes financières (droits finances requis)
**Consulter**
`/profil joueur:@membre` : rapporté, dépensé, net, ratio
`/classement` : rentabilité (ou par net, rapporté, dépensé, transactions)
`/finances` : bilan du clan
`/historique joueur:@membre type:…` : transactions

**Enregistrer (écriture)**
`/rapporte joueur:@membre montant:25000 commentaire:…`
`/depense joueur:@membre montant:… categorie:…`
→ Le bot affiche **un aperçu**, puis demandez **Confirmer**. Un double clic ne crée **pas** de doublon.

**Caisse du clan (droits banque)**
`/banque` : solde **calculé** · `/recette` · `/decaissement` (confirmation demandée)

⚠️ **Règles d'or**
• Montants : **nombres entiers** de 1 à 10¹⁵, pas de décimales.
• L'historique est **immuable** : on ne supprime jamais, on **corrige** avec un motif.
• Le solde de la banque est un **calcul du site**, pas le solde réel du jeu.
```

---

## MESSAGE 6 — Corriger une erreur, Wipe

```
## ✏️ 5. Corriger une erreur (jamais de suppression)
Page **Corrections financières** (droits « corrections »).
1️⃣ Choisissez **une portée** : un **joueur** *ou* la **banque** (jamais les deux à la fois).
2️⃣ Indiquez le **motif** (5 à 300 caractères, obligatoire).
3️⃣ Lisez **l'aperçu** (il précise l'effet sur le solde).
4️⃣ **Confirmez.** Une correction ne peut être annulée / reprise qu'**une seule fois**.
Une session archivée est en **lecture seule**.

## 🚪 6. Départ collectif (`/wipe`)
`/wipe infos` : prochain départ (privé) · `/wipe estimation` : estimation du Wipe (**estimation, jamais une date officielle**)
**Droit de planification :** `/wipe planifier date:JJ/MM/AAAA heure:HH:MM region:…` · `modifier` · `annoncer` · `annuler confirmer:True`
✅ Le départ **planifie seulement** : il ne lance **aucun** Wipe financier.
```

---

## MESSAGE 7 — Opérations

```
## 🗓️ 7. Opérations et COMMAND CENTER
**Membre** (droit répondre) : répondez **Présent / Peut-être / Absent** sur le message Discord ou sur le site. Déclarez vos disponibilités et votre équipement (déclaré, jamais lu dans le jeu).

**Organisateur** (droit modifier / créer)
1️⃣ **Nouvelle opération** (création guidée) : titre, date (heure de **Paris**), places, rôles ciblés.
2️⃣ Ajoutez un **plan** : escouades, missions, matériel, briefing.
3️⃣ **Brouillon** → publiez quand c'est prêt (un brouillon n'est visible de personne d'autre).
4️⃣ Les inscriptions ne s'ouvrent qu'en statut **Inscriptions / Prêt**.
5️⃣ Marquez la **présence** : seule la présence compte pour l'expérience.

**Bon à savoir**
• Une opération ciblée sur des rôles est **invisible** aux autres (404).
• Les rappels sont définis **par opération** ; salon privé obligatoire pour une opération ciblée.
• Escouade ou niveau **ne donne jamais** un droit du site.
```

---

## MESSAGE 8 — Annonces et progression

```
## 📣 8. Annonces
Page **Gestion des annonces** : titre, texte, **rôles ciblés** (facultatif), publication Discord.
• Une annonce ciblée n'est envoyée que dans un salon **réservé** aux rôles visés (revérifié à chaque envoi).
• Les mentions sont **explicites** seulement.

## 🏆 9. Progression et identité
• **Niveaux 1 à 100**, trophées, titres, défis, objectifs. Un niveau **ne donne aucun pouvoir**.
• Les contributions sont **comptées, jamais en montant** : un membre riche n'a aucun avantage.
• **Atelier d'identité** : avatar stylisé, cadre, accent, emblème, titre, devise (200 caractères, texte brut). Carte de joueur exportable en **PNG** (vue publique).
• **Gestion de la progression** / **Gestion de l'identité** : règles, attributions manuelles (motif 5-300 car., jamais négatives), cosmétiques.
• Vous ne pouvez **jamais** modifier votre propre expérience.
```

---

## MESSAGE 9 — Administration

```
## ⚙️ 10. Administration (selon vos droits)
**Permissions** : donnez/retirez des droits par **rôle**. Vous ne pouvez accorder que ce que **vous détenez**, et modifier qu'un rôle **strictement inférieur** au vôtre.
**Configuration du site** : logo, marque, salons de notifications.
**Centre d'automatisation** : tout est **désactivé par défaut**. Choisir un salon → **Tester** (valeurs fictives) → activer. **Exécuter maintenant** envoie les vraies données.
**Rappels privés** : MP aux membres (jamais aux absents du serveur, bouton « Ne plus recevoir »).
**Bot et synchronisation** · **Centre de supervision** (état, problèmes + solutions) · **Journal d'audit** (qui a fait quoi).
**Encyclopédie / Académie / Veille** : rédiger, relire, publier. Rien d'incertain n'est publié automatiquement.
**Confidentialité (RGPD)** : exports et effacements ; chaque effacement demande **deux validateurs**.
```

---

## MESSAGE 10 — Règles de prudence et dépannage

```
## 🛡️ 11. Règles de prudence
• **Ne jamais** partager le lien de connexion ni capturer des finances dans un salon public.
• **Wipe financier** et réglages sensibles : **administrateurs principaux** uniquement, à **deux personnes**.
• Un doute sur un montant ? **Corrigez avec motif**, ne contournez pas.
• Toute action est **tracée à votre nom** dans le journal d'audit.

## 🧰 12. Dépannage
**« Accès réservé » / page absente** → votre rôle n'a pas le droit : demandez à un administrateur.
**« Discord indisponible » (503)** → attendez 1 minute et réessayez.
**La commande n'apparaît pas** → tapez **/aide** ; le bot l'affiche seulement si vous y avez droit.
**Double clic sur Confirmer** → aucun doublon ; vérifiez l'historique.
**MP non reçu** → l'utilisateur a fermé ses messages privés.
**Autre problème** → **Centre de supervision**, puis contactez un administrateur.
```
