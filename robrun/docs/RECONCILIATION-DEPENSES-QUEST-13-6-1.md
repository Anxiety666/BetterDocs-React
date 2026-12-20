# Réconciliation du journal Quest (20/12/2026)

Commande : `node tools/imagegen/cli.mjs quest-reconcile` (lecture seule ; chaîne des soldes, doublons, somme, comparaison au solde réel ; code 5 au moindre écart).

## Constat avant le catalogue complémentaire
| Élément | Valeur |
|---|---|
| Lignes du journal | **20** = **19 générations facturées** + **1 échec** (`Unavailable`, débit 0) |
| Chaîne des soldes | continue (chaque solde « avant » = solde « après » précédent), aucun doublon |
| Somme du journal | **0,1365** = baisse réelle du solde Quest (5,248 → 5,1115) |
| Solde payant | **0,18625 inchangé**, 0 débité |

## Détail (par poste)
| Poste | Générations facturées | Coût |
|---|---|---|
| Comparatif de modèles (z-image 1024², klein, FLUX.1.1 Pro, FLUX.2 Flex, z-image 1536², z-image 1280²) | 6 | **0,0845** |
| Planches des lots B à E (z-image 1536², graines 7 et 11) | 13 | **0,052** |
| Échec sans débit | 1 | 0 |
| **Total** | **19** | **0,1365** |

Les 14 planches de lots = 13 générations facturées + la planche B1 (graine 7) reprise de l'essai 1536² (aucun doublon de débit). Les erreurs du rapport précédent : « 20 générations » désignait les 20 LIGNES (dont l'échec) ; le comparatif comptait bien 6 générations facturées (0,0845) mais le texte parlait d'« essais » sans le préciser.

## Plafonds
Autorisation initiale (0,80) **remplacée** par : 0,1365 déjà dépensés + **0,38 supplémentaires** (catalogue complémentaire, reprises comprises) = plafond cumulé **0,5165**. Étape `catalogue-13-6-1` : plafond propre 0,38 vérifié avant chaque appel (`--stage`). Le journal reste en ajout seul ; les nouvelles lignes portent `stage`, `label`, `out`.
