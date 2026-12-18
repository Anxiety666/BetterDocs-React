# ROB RUN ASSETS COMPLETE — recherche des sources (phase 13.4.1)

Recherche menée le 18/12/2026 depuis le poste de développement, en prolongement de `RESSOURCES-JEU-RECHERCHE-13-2-3.md` (non répétée). Pour chaque source : **disponibilité technique** et **droit de réutilisation** sont distingués. **Aucune protection technique n'a été contournée** : une page qui répond 403, 429 ou un défi Cloudflare est notée « non lue », jamais forcée.

## 1. Résultat en une phrase

Les images existent et sont servies publiquement par plusieurs sites, mais **aucune source n'accorde, à ce jour, un droit de copie ou d'affichage ailleurs**. Le droit appartient à l'éditeur (Kefir) ; MetaForge le rappelle lui-même (« toute la propriété intellectuelle et les ressources liées aux jeux sont réservées à leurs propriétaires »). La seule voie propre est donc **une autorisation écrite** : les demandes sont prêtes (`DEMANDES-AUTORISATION-13-4-1.md`). Le site continue d'afficher des silhouettes originales tant qu'elle n'existe pas.

## 2. Sources examinées

| # | Source | Disponibilité technique | Droit de réutilisation | Lu / limite |
| --- | --- | --- | --- | --- |
| 1 | **MetaForge, API** (`metaforge.app/api-access`) | Données structurées gratuites (20 requêtes/min/IP sans clé), 482 objets, clé d'icône par objet, **aucune URL d'image** dans la réponse | Données : libres **avec lien visible vers metaforge.app dans le pied de page**, mise en cache, `User-Agent` nommé. Images : **aucune clause** ; pied de page : ressources du jeu réservées à leurs propriétaires. Précision utile : « la plupart des données sont réunies par leur équipe et la communauté, **pas fournies par les studios** » | Page lue (200) |
| 2 | **MetaForge, pages** (`/rob-run/database`, `/terms`, `/about`) | Les images s'y affichent ; pages protégées (403/défi) pour un client automatisé | Non établi. `/about` : « nous travaillons directement avec les développeurs et sommes ouverts aux collaborations », société **METAFORGE GAMING LTD** (n° 16877245, Poole, Royaume-Uni), contacts « affaires » et « général » via **ticket Discord** ; `/terms` : e-mail masqué dans les résultats | Résumés de recherche uniquement ; pages **403, non contournées** |
| 3 | **Kefir** (éditeur/développeur, AP Kefir Limited, Limassol) | Aucun kit de presse ni ressource téléchargeable trouvé | Droits réservés. Un **programme créateur** existe (« ROB RUN Partner Program » sur Steam : contenus vidéo, pas d'autorisation d'images). `kefirgames.com/creators` concerne **un autre jeu de Kefir** (Last Day on Earth) : ses critères ne s'appliquent pas à ROB RUN. Le site Kefir propose aussi des partenariats pour studios externes | Pages Steam et Discord **injoignables** depuis ce poste (hôte non autorisé) ; informations issues de résumés et d'un wiki de fans |
| 4 | **Steam** (appli 4262460) | Visuels de la fiche (promotion) | Promotion de l'éditeur ; pas une licence de réutilisation. Adresse d'assistance Kefir indiquée sur la fiche | Non lue (hôte non autorisé) |
| 5 | **TheGamesWiki** (`thegameswiki.com/rob-run`) | Listes d'armes et d'équipement, texte | Licence du site **non lue** (429 à la lecture) ; pas de licence libre annoncée dans les résultats | Non lue |
| 6 | **Autres guides** (Bloxodes, Gaming ProMax, Grindnstrat, MMOGAH, U4GM, PowerUp, GamesFuze, FandomWire) | Captures, tableaux d'armes | Captures de l'éditeur ; sites commerciaux, aucune licence libre | Effectifs divergents : 46 variantes d'armes (Gaming ProMax, MetaForge) vs « 50 armes sur 547 objets » (Grindnstrat) |
| 7 | **GitHub / itch.io / Fab / Sketchfab** | Recherche « rob run items icons json » : **aucun dépôt ni jeu de données ROB RUN** (résultats pour STALCRAFT, FiveM, Roblox, etc.) | — | Un dépôt pourrait exister sous un autre nom |
| 8 | **Sources russophones, turque, japonaise** | Articles d'actualité (techora, vgtimes, Milli Gazete, GameWith) : aucun jeu de données ni d'icônes réutilisables | — | Deux hôtes injoignables ici |
| 9 | **Fichiers du jeu** (extraction) | Techniquement possible sur la machine d'un joueur | **Interdite sans accord écrit de l'éditeur** ; hors périmètre, **non tentée** | — |
| 10 | **Outil d'export officiel / kit créateur / SDK de mods** | **Aucun trouvé** | — | — |

## 3. Exemple de comparaison de bases (objets)

| Source | Objets | Armes |
| --- | --- | --- |
| MetaForge (API, 17/12) | **482** | 46 (17 familles Mk) |
| Grindnstrat (guide) | « 547 » | « 50 » |
| Gaming ProMax | — | 46 variantes |

L'écart de 65 objets (547 vs 482) n'est pas résolu et **n'est pas présenté comme certain** : il peut s'agir d'objets de jeu absents de MetaForge (catégories vêtements, événements), de doublons, ou d'un autre état du jeu. À éclaircir avec MetaForge (question incluse dans la demande).

## 4. 3D, textures, rendus

Aucun modèle GLB/GLTF/FBX/OBJ, aucune texture ni rendu officiel n'a été trouvé en accès autorisé. Conséquence inchangée : **pas d'inspecteur 3D, aucun faux modèle**. Bloqueur précis : modèles inexistants en accès public ; ils ne pourraient venir que de Kefir (demande n° 3 de la lettre à Kefir).

## 5. Ce qui débloque, dans l'ordre

1. **Réponse écrite de Kefir** (la seule qui couvre toutes les images et un éventuel 3D).
2. À défaut, **réponse écrite de MetaForge** indiquant qu'elle détient l'autorisation de redistribuer ses icônes et qu'elle étend cette autorisation (elle dit travailler directement avec les studios).
3. Dès un accord : `npm run assets:import -- --dir=<dossier> --apercu`, puis `--appliquer`, puis validation groupée dans `/admin/ressources` en décrivant l'accord reçu.

## 6. Limites de cette recherche

Moteur de recherche seul ; pas d'accès aux serveurs Discord, forums fermés, Steam, ni aux pages protégées. Aucune adresse e-mail n'a été devinée. Une source non listée peut exister.
