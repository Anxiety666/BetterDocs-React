# Audit du catalogue cosmétique (phase 13.5.1)

Généré par `npx tsx scripts/identity-audit.ts`. 43 cosmétiques propres à l’identité + 12 titres.

## Utilité par catégorie

- **Cadres** : Entoure votre avatar partout où les autres membres vous voient : classements, escouades, participants, annuaire, fiche de joueur.
- **Bannières** : Fond de votre fiche de joueur et de votre carte exportée.
- **Couleurs** : Colore votre fiche, votre aperçu et l’embed Discord de /niveau.
- **Titres** : S’affiche sous votre nom dans les classements, la fiche de joueur, la carte exportée et /niveau.
- **Emblèmes** : L’écusson de votre palier de niveau suit votre nom dans la fiche, la carte exportée et Discord ; il se porte tout seul.
- **Médailles** : Marque vos accomplissements dans la liste de vos trophées ; elle se porte toute seule.
- **Trophées** : Se choisit pour la vitrine de votre fiche de joueur et de votre carte exportée (jusqu’à six).
- **Récompenses saisonnières** : Distinction de collection : elle raconte votre parcours de saisons, sans effet sur l’apparence.
- **Récompenses spéciales** : Distinction de collection : elle marque un accomplissement collectif ou secret, sans effet sur l’apparence.

## Inventaire

| Élément | Catégorie | Rareté | Condition | Secret |
| --- | --- | --- | --- | --- |
| Cadre de recrue (`frame:recrue`) | Cadres | COMMON | Disponible pour tous les membres. | non |
| Cadre d’acier (`frame:acier`) | Cadres | UNCOMMON | Atteindre le niveau 10. | non |
| Cadre d’opérateur (`frame:operateur`) | Cadres | RARE | Trophée « Toujours présent » : 15 opérations réellement effectuées. | non |
| Cadre du diplômé (`frame:diplome`) | Cadres | RARE | Trophée « Diplômé » : 1 parcours d’Académie terminé en entier. | non |
| Cadre de vétéran (`frame:veteran`) | Cadres | EPIC | Atteindre le niveau 30. | non |
| Cadre couronné (`frame:couronne`) | Cadres | LEGENDARY | Atteindre le niveau 75. | non |
| Cadre de ronces (`frame:ronce`) | Cadres | UNCOMMON | Atteindre le niveau 5. | non |
| Cadre de sentinelle (`frame:sentinelle`) | Cadres | RARE | Opérations réellement effectuées : 10. | non |
| Cadre de forge (`frame:forge`) | Cadres | RARE | Atteindre le niveau 20. | non |
| Cadre du cartographe (`frame:cartographe`) | Cadres | RARE | Objectifs collectifs auxquels vous avez contribué : 3. | non |
| Cadre de givre (`frame:givre`) | Cadres | EPIC | Saisons jouées : 1. | non |
| Cadre de laurier (`frame:laurier`) | Cadres | EPIC | Trophée « Érudit » : 15 quiz réussis (70 % ou plus). | non |
| Cadre du phare (`frame:phare`) | Cadres | EPIC | Atteindre le niveau 50. | non |
| Cadre de l’aube (`frame:aube`) | Cadres | LEGENDARY | Atteindre le niveau 90. | non |
| Quartier général (`banner:quartier-general`) | Bannières | COMMON | Disponible pour tous les membres. | non |
| Bibliothèque (`banner:bibliotheque`) | Bannières | UNCOMMON | Modules d’Académie terminés : 1. | non |
| Amphithéâtre (`banner:amphitheatre`) | Bannières | RARE | Trophée « Studieux » : 5 modules d’Académie terminés. | non |
| Table de guerre (`banner:table-de-guerre`) | Bannières | UNCOMMON | Opérations réellement effectuées : 5. | non |
| Salle des veilles (`banner:salle-des-veilles`) | Bannières | UNCOMMON | Semaines actives : 4. | non |
| Poste de renseignement (`banner:poste-de-renseignement`) | Bannières | RARE | Trophée « Érudit » : 10 quiz réussis (70 % ou plus). | non |
| Nuit du clan (`banner:nuit-du-clan`) | Bannières | EPIC | Atteindre le niveau 25. | non |
| Aube légendaire (`banner:aube-legendaire`) | Bannières | LEGENDARY | Atteindre le niveau 75. | non |
| Forge du clan (`banner:carte-forge`) | Bannières | RARE | Défis accomplis : 10. | non |
| Veille radio (`banner:carte-veille`) | Bannières | UNCOMMON | Semaines actives : 8. | non |
| Archives (`banner:carte-archives`) | Bannières | RARE | Modules d’Académie terminés : 10. | non |
| Convoi (`banner:carte-convoi`) | Bannières | RARE | Départs collectifs effectués : 2. | non |
| Avant-poste gelé (`banner:carte-givre`) | Bannières | EPIC | Saisons jouées : 2. | non |
| Légende (`banner:carte-legende`) | Bannières | LEGENDARY | Atteindre le niveau 90. | non |
| Braise (`accent:braise`) | Couleurs | COMMON | Disponible pour tous les membres. | non |
| Ambre (`accent:ambre`) | Couleurs | COMMON | Disponible pour tous les membres. | non |
| Sauge (`accent:sauge`) | Couleurs | COMMON | Disponible pour tous les membres. | non |
| Azur (`accent:azur`) | Couleurs | COMMON | Disponible pour tous les membres. | non |
| Lagon (`accent:lagon`) | Couleurs | UNCOMMON | Atteindre le niveau 5. | non |
| Orchidée (`accent:orchidee`) | Couleurs | RARE | Atteindre le niveau 15. | non |
| Camélia (`accent:camelia`) | Couleurs | RARE | Parcours d’Académie terminés : 1. | non |
| Or ancien (`accent:or-ancien`) | Couleurs | EPIC | Atteindre le niveau 50. | non |
| Première saison (`seasonal:premiere-saison`) | Récompenses saisonnières | RARE | Saisons jouées : 1. | non |
| Habitué des saisons (`seasonal:habitue-des-saisons`) | Récompenses saisonnières | EPIC | Saisons jouées : 3. | non |
| Vétéran des saisons (`seasonal:veteran-des-saisons`) | Récompenses saisonnières | LEGENDARY | Saisons jouées : 6. | non |
| Esprit de clan (`special:esprit-de-clan`) | Récompenses spéciales | RARE | Objectifs collectifs auxquels vous avez contribué : 3. | non |
| Défis relevés (`special:defis-releves`) | Récompenses spéciales | EPIC | Défis accomplis : 20. | non |
| Sceau du bibliothécaire (`special:bibliothecaire`) | Récompenses spéciales | LEGENDARY | (masquée tant que verrouillé) | oui |
| Flamme de la semaine de feu (`special:semaine-de-feu`) | Récompenses spéciales | EPIC | (masquée tant que verrouillé) | oui |

## Anomalies

Aucune anomalie : toutes les récompenses sont atteignables avec le contenu actuel, aucune n’est redondante, la rareté suit la difficulté, les secrets dépendent de trophées secrets.
