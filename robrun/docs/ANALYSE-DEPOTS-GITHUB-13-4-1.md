# Analyse des dépôts GitHub ROB RUN (13.4.1, lecture autorisée par l'utilisateur)

Lecture seule (clone superficiel hors du dépôt). Rien n'a été importé, validé ni déployé.

| Dépôt | Licence du code | Images | Droits sur les images | Décision |
| --- | --- | --- | --- | --- |
| k11pa/rob-run-atlas | aucun fichier LICENSE | « icônes originales » du jeu, archives découpées `resources/assets.zip.*` (build Steam 26342425) | README : « Les droits sur les images du jeu restent aux ayants droit de ROB RUN ; l'hébergement ici ne transfère aucune licence » | Non réutilisable |
| RKANOTAI/robrun-carte | aucun fichier LICENSE | tuiles de carte + 4 fichiers de cargaison ; icônes d'objets chargées depuis EveryGameStat | README : « ROB RUN et ses visuels © Kefir » | Non réutilisable |
| LCozzoli/RobRunCollectionsHelper | GPL-3.0 (code, © SegFault) | `src/data/icons` et `distractors` (PNG d'objets du jeu) | README : icônes et textes « propriété de leurs propriétaires », inclus pour la reconnaissance seulement | Non réutilisable (la GPL ne couvre pas les images du jeu) |

Autres dépôts trouvés par la recherche : ce sont en grande majorité des dépôts de triche ou de logiciels douteux, volontairement non consultés.

Conclusion : aucune source publique ne donne le droit de réutiliser les images. Couverture authentique : 0 / 495. Les silhouettes restent un repli.
Correspondances préparées : `docs/ressources/correspondance-images-2026-12-18.json`. Dès qu'une autorisation écrite de Kefir existe : `npm run assets:import -- --dir=<dossier> --apercu`, puis `--appliquer`, puis validation par lot avec le texte de licence.
