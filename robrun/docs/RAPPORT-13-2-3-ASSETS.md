# Rapport — ROB RUN ASSETS : collection authentique (phase 13.2.3)

Relevé du 17 décembre 2026. Aucune dépense, aucun appel LLM, aucune action sur Discord, aucune image du jeu déployée. Recherche détaillée : `docs/RESSOURCES-JEU-RECHERCHE-13-2-3.md`.

## 1. Résultats chiffrés

| Question | Réponse |
| --- | --- |
| Objets identifiés (MetaForge, API publique) | **482** (valeur 231, base 81, clés/outils 58, armes 46, améliorations de véhicules 17, armures/sacs 14, drogues 13, munitions/grenades 9, véhicules 8, soins 5) |
| Identifiants d'icône distincts | **481** (1 clé partagée : `defense_module_1` par `electronic-fuse-1` et `-4` → association incertaine signalée) |
| Noms portés par plusieurs objets | **30** (Safe Key ×14, Room Key ×13, Painting ×4…) → jamais d'association par le nom |
| Armes | 46 en 17 familles (13 en Mk1-2-3, 3 en Mk1-2, 1 en Mk2) |
| Ressources graphiques authentiques trouvées | identifiants et clés d'icône : oui ; **fichier image, modèle 3D ou texture à droits établis : aucun** |
| Ressources réutilisables légalement | **0** (MetaForge réserve les actifs du jeu à leurs propriétaires ; Kefir ne publie ni charte de contenu communautaire ni dossier de presse) |
| Couverture illustrée par catégorie | **0 %** partout (482 manquantes) |
| Modèles 3D | **0** (aucun modèle, aucune texture, aucun datamine autorisé trouvé) → inspecteur 3D non construit, rien de fabriqué |
| Écart non résolu | guides tiers : 547 objets / 50 armes contre 482 / 46 ici ; non présenté comme certain |

Limites de la recherche : moteur de recherche seulement ; pages MetaForge et conditions derrière un défi Cloudflare (non contourné) ; aucun forum ou Discord fermé consulté ; vêtements, skins, équipement de police non confirmés.

## 2. Ce qui est réellement intégré (inactif tant qu'aucun droit n'est établi)

- **Catalogue central `GameAsset`** (migration additive, 482 lignes via `npm run assets:sync`) : id stable, id source, noms, catégorie, famille/rang de variante, licence, statut, empreinte. Contraintes SQL : une image n'est `VALIDATED` qu'avec licence vérifiée, chemin local sûr et empreinte ; le rôle du bot a SELECT seulement, pas de DELETE.
- **Politique d'affichage** (`packages/core/src/assets`) : image affichée seulement si validée + licence vérifiée + fichier local. Sinon silhouette originale. Une variante n'hérite jamais de l'image d'une autre.
- **Synchronisation non destructive** : ajoute les nouveautés, ne touche ni aux images, ni aux licences, ni aux noms français validés ; objets disparus signalés.
- **Centre d'administration `/admin/ressources`** (lecture `wiki.edit`, écriture `wiki.manage`, aucune permission nouvelle) : totaux, couverture par catégorie, associations incertaines, proposer/valider/rejeter une image (audit), synchronisation contrôlée.
- **Emplacements d'affichage** : encyclopédie (grille/fiche), STRATEGY (atelier d'armes), sources de l'assistant, vignette Discord (assistant seulement, URL construite par le catalogue, jamais par le LLM).
- **Pipeline Sharp** `tools/assets-optimize.mjs` : validation format/dimensions/taille, dédoublonnage SHA-256, WebP à 4 largeurs avec transparence.

## 3. Validation visuelle

Captures avant (état réel, sans image) : ordinateur, iPhone SE, Pixel 7 pour encyclopédie (armes), STRATEGY (armes), INTELLIGENCE, ACADEMY, opérations, `/admin/ressources` (ZIP). Une **image synthétique d'essai** (pas une image du jeu, supprimée ensuite) a prouvé le mécanisme d'affichage et fait apparaître un vrai défaut : l'image débordait de son emplacement (classes de taille contradictoires) → corrigé dans `GameItemVisual`. axe-core : 0 violation sur les 3 pages × 3 appareils. Aperçu Discord : vignette testée par les tests du bot ; elle exige un chemin public, non activé (site privé).

## 4. Performance et stockage (mesures sur mes propres rendus, pas sur des actifs du jeu)

WebP moyen : 1,2 Ko (48 px), 2,9 Ko (96), 7,3 Ko (192), 18,5 Ko (384). Estimation pour 482 objets : ≈ 14,4 Mo en 4 largeurs, ≈ 5,5 Mo en 3 (48/96/192) ; ≈ 7 Ko par carte. Chargement différé, dimensions réservées, repli neutre, aucun hotlinking, aucun service payant, **aucune hausse Railway nécessaire** (≈ 14 Mo de statique).

## 5. Les 158 icônes

Les icônes « type d'objet » (armes, munitions, soins, clés, véhicules…) deviendraient superflues si Kefir/MetaForge autorisent les vraies icônes : **économie potentielle ≈ la majorité des 2,25 pollen estimés**, à confirmer catégorie par catégorie. À conserver en créations propres : univers du site, fonctions de clan, récompenses, trophées, identité future. Les concepts « Quartier général » et « Intelligence » seront améliorés plus tard. **Aucune génération lancée.**

## 6. Décisions qui vous reviennent

1. Demander une autorisation écrite à Kefir (et à MetaForge pour leurs fichiers) pour utiliser les icônes d'objets.
2. Si obtenue : déposer les fichiers dans `apps/web/public/game-assets/`, les valider un à un dans `/admin/ressources` avec la licence.
3. Pour les vignettes Discord : décider de servir publiquement `/game-assets/` (non fait).
4. Sans autorisation : garder les silhouettes originales ; confirmer ou non l'usage des 158 icônes sur les seuls univers/trophées.

Non traité volontairement : 3D, quiz/annonces illustrés, embeds enrichis (rien d'authentique à afficher). Benchmark n° 15 non adapté ; guide Groq/Cloudflare conservé ; phase 13.3 non commencée.
