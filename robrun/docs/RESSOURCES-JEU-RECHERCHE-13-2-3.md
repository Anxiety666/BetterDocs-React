# ROB RUN ASSETS — recherche des ressources authentiques (phase 13.2.3)

Recherche menée le 17/12/2026. **Conclusion : aucune image, aucun modèle 3D ni aucune texture du jeu n'est aujourd'hui réutilisable avec un droit établi.** L'inventaire des objets, lui, est complet et exploitable. Le site n'affiche donc aucune image du jeu ; le catalogue central est prêt à en recevoir dès qu'une autorisation existe.

## 1. Sources examinées

| Source | Ce qu'elle apporte | Images / modèles | Droits |
| --- | --- | --- | --- |
| **MetaForge, API publique** (`metaforge.app/api/rob-run/items`) | 482 objets structurés : identifiant (`slug`), clé d'icône (`icon`), catégorie, type, palier, prix, statistiques, texte anglais | **Désigne** l'icône de chaque objet (482 clés, 481 distinctes) mais ne fournit **aucune URL ni fichier d'image** dans la réponse | Données libres et gratuites **à condition d'un lien visible vers metaforge.app** (page « API Access », lue). Le pied de page précise : « All intellectual property and assets related to these games themselves are reserved by their respective owners. » |
| **MetaForge, pages du site** (base de données, collections) | Présentation des objets | Les images y sont affichées, mais la page est protégée par un défi Cloudflare ; ses conditions (`/terms`) ont répondu 403 à une lecture automatisée. **Je n'ai pas contourné cette protection.** | Non établis. Aucune clause de réutilisation d'images lue. |
| **Kefir (éditeur)** : centre d'aide, conditions, Steam | Règles de conduite, bannissements, annonces | Aucune ressource téléchargeable, aucun kit de presse trouvé, aucune politique de contenu communautaire (« fan content ») trouvée | Droits réservés à l'éditeur. Un programme partenaire existe (créateurs) mais ne couvre pas la réutilisation d'images. |
| **Steam** (appli 4262460) | Joueurs, actualités | Visuels de la fiche magasin (promotion) | Visuels promotionnels : pas une licence de réutilisation dans un autre site. |
| **Wikis et guides communautaires** (thegameswiki.com, bloxodes.com, gamingpromax, grindnstrat, vgtimes.ru, gamerch.com, mmogah…) | Listes d'armes, équipement, paliers, avis | Captures et icônes appartenant à l'éditeur ; aucune licence libre annoncée | Non établis. Les effectifs divergent (46 armes ici, « 17 » = familles ailleurs, « 547 objets » dans un guide contre 482 dans l'API). |
| **GitHub, itch.io, Fab, Sketchfab, CGTrader, ArtStation** | Aucun dépôt ni kit ROB RUN trouvé (les résultats portent sur le kéfir, produit laitier, ou d'autres jeux) | Aucun | — |
| **Recherches en russe, chinois, japonais** | Un guide russe (vgtimes.ru) et des guides traduits ; aucun inventaire ni dépôt d'images | Aucun | — |
| **Fichiers du jeu** | Non consultés : aucune autorisation d'extraction n'a été trouvée | — | Hors périmètre sans accord écrit de l'éditeur |

Limite de la recherche : je ne dispose que d'un moteur de recherche, sans accès aux serveurs Discord communautaires, aux forums fermés ni aux pages protégées par défi. Une source non listée ici peut exister.

## 2. Inventaire des objets (preuve : `docs/ressources/inventaire-objets-metaforge.json`)

**482 objets** (API MetaForge, relevé du 17/12/2026), répartis ainsi : valuables 231, base 81, keys-tools 58, weapons 46, car-upgrades 17, armor-bags 14, drugs 13, ammo-grenades 9, vehicles 8, medicine 5.

- **Armes : 46**, en **17 familles** (13 familles Mk1-Mk2-Mk3, 3 familles Mk1-Mk2, 1 famille Mk2 seule). 16 fusils d'assaut, 15 pistolets-mitrailleurs, 9 fusils à pompe, 6 pistolets. Seules les armes portent des suffixes Mk.
- **Clés d'icône : 482 objets en ont une, 481 sont distinctes.** Un doublon : `defense_module_1` est partagé par *Electronic Fuse* (`electronic-fuse-1` et `-4`). L'association par identifiant y est donc ambiguë : à trancher par un humain (le catalogue l'affiche comme « association incertaine »).
- **30 noms portés par plusieurs objets** (14 « Safe Key », 13 « Room Key », 4 « Painting », 4 « Versatile Pouch », 3 « Sports Bag »…). Ils se distinguent par leur identifiant, pas par leur nom : **une association par nom donnerait de mauvaises images**. Le catalogue n'associe donc que par `slug`/clé d'icône.
- **Aucune base concurrente structurée** n'a été trouvée : la comparaison des bases se limite à l'écart de dénombrement (482 vs « 547 »; 46 armes vs « 50 » vs « 17 »). Cet écart n'est pas résolu et n'est pas présenté comme certain.
- Catégories absentes de la source mais citées par les guides (vêtements, skins, équipements de police…) : **non confirmées**, non inventées.

## 3. Modèles 3D, textures, rendus

| Type | Disponibilité constatée |
| --- | --- |
| Icônes d'inventaire officielles | Existent (clés d'icône), **mais aucun fichier réutilisable avec droit établi** |
| Rendus 2D officiels | Non trouvés |
| Captures d'écran | Présentes dans guides et wikis, propriété de l'éditeur, non réutilisables |
| Modèles 3D authentiques | **Aucun trouvé** |
| Textures originales | **Aucune trouvée** |
| Créations communautaires | Aucune sous licence libre trouvée |

Conséquence : **pas d'inspecteur 3D**. Three.js / React Three Fiber / GLTF-GLB sont techniquement adaptés (chargement à la demande, import dynamique) mais construire un visualiseur sans modèle authentique serait une vitrine vide. Il sera étudié si un modèle autorisé apparaît ; aucun faux modèle n'est fabriqué.

## 4. Que faire pour obtenir les images ? (décisions pour vous)

1. **Demander l'autorisation à Kefir** (support ROB RUN, programme partenaires) pour utiliser les icônes d'inventaire dans un site de clan privé et dans des embeds Discord. Joindre la description de l'usage (site privé, non commercial, crédit du jeu).
2. **Demander à MetaForge** s'ils autorisent l'usage de leurs fichiers d'icônes ou s'ils les ont reçus de l'éditeur sous licence.
3. Tant qu'aucune autorisation écrite n'existe, le site garde les emplacements neutres. Si l'autorisation arrive : déposer les fichiers dans `apps/web/public/game-assets/`, les proposer puis les valider dans `/admin/ressources` (licence décrite obligatoire, vérifiée aussi par la base).

## 5. Ce qui a été construit (gratuit, réversible, aucun droit incertain déployé)

- **Catalogue central `GameAsset`** (migration additive, rôle bot en lecture seule, jamais de DELETE) : identifiant stable = `slug` de la source, clé d'icône, noms (EN, FR, autres), catégorie, type, variante (famille + rang), image principale et secondaires, modèle 3D, source, licence, version du jeu, date de vérification, statut de validation, empreinte SHA-256, disponibilité.
- **Garde-fous appliqués par le code ET par la base** : une image n'est affichable que si statut VALIDÉ + licence VÉRIFIÉE décrite + fichier local + empreinte ; chemin strictement local (`/game-assets/…`), jamais d'URL externe ni d'URL fournie par un modèle de langage ; contrainte SQL équivalente.
- **Synchronisation contrôlée** (`npm run assets:sync -- --inventaire | --appliquer`) : ajoute les nouveaux objets sans image, ne touche jamais une image, une licence, un nom français ni un champ verrouillé ; signale un objet disparu de la source sans le supprimer.
- **Administration `/admin/ressources`** : chiffres, filtres, associations incertaines, licences non vérifiées ; proposer / valider / rejeter (audit).
- **Composants** : emplacement neutre à dimensions réservées là où une image existera (encyclopédie, STRATEGY, assistant, Discord) ; aucune requête réseau tant qu'aucune image n'est validée.
- **Tests** : politique d'affichage, jamais d'URL externe, variantes distinctes, synchronisation non destructive, contraintes SQL.
