# Phase 13.4.1 — ROB RUN ASSETS COMPLETE : rapport

Date : 18/12/2026. Branche `claude/robrun-phase1-infra-auth-ex6u8m`. Aucune dépense, aucun appel LLM, aucune action sur le vrai Discord, aucun déploiement, aucun renommage.

## 1. Résultat honnête en cinq lignes

- **Aucune image authentique n'est intégrée, car aucune autorisation n'existe.** Les images sont servies publiquement par des sites tiers (disponibilité technique), mais le droit appartient à Kefir ; MetaForge le rappelle (`docs/RECHERCHE-SOURCES-13-4-1.md`). Je n'ai rien téléchargé, rien extrait des fichiers du jeu, contourné aucune protection (403/429/défi : notés « non lus »).
- **Le catalogue est rafraîchi : 495 objets** (482 le 17/12 → +13 : valuables 231→242, base 81→83), relevé conservé dans `docs/ressources/slugs-metaforge-2026-12-18.json` (identifiant, icône, nom, catégorie). Les 495 ont une clé d'icône ; 1 clé partagée (association incertaine, laissée à un humain) ; 30 noms identiques ; 17 familles Mk.
- **Les demandes d'autorisation sont prêtes** (anglais, français, russe) avec les canaux réels : `docs/DEMANDES-AUTORISATION-13-4-1.md`. **Rien n'a été envoyé.**
- **3D : aucun modèle authentique trouvé** → pas d'inspecteur, pas de faux modèle ; bloqueur précis documenté.
- **L'intégration est prête et testée** : dès qu'une image est validée, elle apparaît partout où le catalogue est branché (encyclopédie, STRATEGY, et désormais l'équipement du COMMAND CENTER) ; sinon silhouette originale.

## 2. Clôture technique du COMMAND CENTER (partie 1)

Livrée dans `31bb220` : droits PostgreSQL du bot restreints aux seules tables nécessaires (migration additive `20270320090000` + script de rôles), export RGPD complet (`commandCenter`), séries atomiques et idempotentes, création guidée à clé d'idempotence, budget protégé par `contributions.view`, `eventId`/`squadId` validés, compositions concurrentes (`expectedVersion` → 409), briefings multilignes, boutons Discord masqués hors inscription, rappels par défaut réglables. **Non fait** : modèles d'automatisation dédiés au COMMAND CENTER (les automatisations « opérations » existantes sont réutilisées).

## 3. Sources (partie 2) et permissions (partie 3)

Voir `docs/RECHERCHE-SOURCES-13-4-1.md` (10 sources, disponibilité technique ≠ droit) et `docs/DEMANDES-AUTORISATION-13-4-1.md` (canaux : support Kefir via la page Steam, centre d'aide et page partenariats de Kefir, Discord officiel du jeu ; MetaForge : page About, ticket Discord `discord.gg/8UEK9TrQDs`, e-mail des conditions). Limites : Steam, Discord et plusieurs pages sont injoignables depuis ce poste ; aucune adresse n'a été devinée.

## 4. Catalogue (partie 4)

| Catégorie | 17/12 | 18/12 |
| --- | --- | --- |
| valuables | 231 | 242 |
| base | 81 | 83 |
| keys-tools | 58 | 58 |
| weapons | 46 | 46 |
| car-upgrades | 17 | 17 |
| armor-bags | 14 | 14 |
| drugs | 13 | 13 |
| ammo-grenades | 9 | 9 |
| vehicles | 8 | 8 |
| medicine | 5 | 5 |
| **Total** | **482** | **495** |

Catégories citées par la demande mais **absentes de la source** (vêtements, cartes d'accès, composants électroniques à part, objets d'événement) : non confirmées, non inventées. L'écart avec « 547 » (un guide) reste ouvert et fait l'objet d'une question à MetaForge. `npm run assets:sync -- --appliquer` ajoutera les 13 nouveaux objets sans image dans la base de l'environnement concerné (action à faire au déploiement, jamais d'image ni de validation implicites).

## 5. Récupération et intégration (partie 5), 3D (partie 6)

Chaîne inchangée et réutilisée : `assets:import --apercu` → `--appliquer` → validation groupée (licence décrite obligatoire) ; association par identifiant, transparence et WebP 48/96/192/384, dédoublonnage SHA-256, provenance et licence en base. **Aucune image n'a pu passer cette chaîne faute d'accord.** 3D : GLB/GLTF/FBX/OBJ introuvables en accès autorisé ; Three.js reste le choix technique si Kefir en fournit.

## 6. Intégration dans les univers (parties 7-8)

- Déjà branchés (13.2.3/13.2.4) : encyclopédie (inventaire, détail), STRATEGY (comparateur d'armes, équipement en sac).
- **Nouveau** : COMMAND CENTER — équipement recommandé et éditeur de composition affichent l'image validée de l'objet (`GameImageThumb`, rien sans image : aucun trou ni requête). `loadGameImages` indexe aussi par identifiant de catalogue.
- Non modifiés faute d'image : ACADEMY, INTELLIGENCE, LIVE, Discord, Wipe. Ils continuent de n'afficher que du texte/silhouettes ; l'ajout de vignettes Discord exigerait une URL publique de fichier validé (`assetThumbnailUrl`, déjà existante) et ne sert à rien avant la première validation. Je ne l'ai donc pas câblé « à vide ».
- Qualité visuelle (grandes images, raretés, galeries) : à finaliser sur de **vraies** images ; produire un décor sur des silhouettes n'aurait pas de valeur. Aucune capture « avant/après » d'images du jeu n'existe : il n'y en a pas.

## 7. Suivi de couverture (partie 9)

`/admin/ressources` affiche désormais : images **trouvées** (fichier présent), **intégrées et autorisées**, **en attente d'autorisation**, manquantes, variantes sans image / total des variantes, modèles 3D, couverture par catégorie (intégrées · trouvées / total, variantes manquantes) et provenance (sources, objets avec adresse documentée). Aujourd'hui : 495 objets, 0 trouvée, 0 intégrée — chiffres non falsifiés. Test : `phase1341-assets-coverage`.

## 8. Icônes du site, performance (parties 10-11)

Catalogue des 50 icônes du site séparé et inchangé ; aucune génération, aucun pollen. Performance : tant qu'aucune image n'est validée, coût nul (aucune requête). Ensuite : WebP 4 largeurs, `loading="lazy"`, dimensions réservées, carte `slug/id → chemin` bornée à 1000 entrées, aucun service ni stockage nouveau (fichiers servis par le site, `/game-assets/` non public).

## 9. Ce qui bloque, et l'action précise

**Une réponse écrite de Kefir** (ou, à défaut, de MetaForge confirmant qu'elle peut redistribuer ses icônes). Action : envoyer le message de `docs/DEMANDES-AUTORISATION-13-4-1.md` §2 (ou §3) depuis votre identité, par le support lié à la page Steam du jeu ou le Discord officiel. Dès la réponse : me la transmettre et fournir le dossier d'images (ou autoriser leur récupération) ; je lance `assets:import --apercu` puis la validation groupée.
