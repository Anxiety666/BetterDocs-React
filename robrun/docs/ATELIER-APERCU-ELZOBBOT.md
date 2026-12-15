# Atelier de prévisualisation d'El Zobbot (phase 12.9.3)

Voir les messages du bot **sans Discord, sans envoi, sans base de données**. Les messages sont construits par les **vrais constructeurs** du dépôt (`buildCustomSample`, `buildPreset`, `withSiteButton`, `presetLinkOf` du cœur ; `callout`, `meter`, `statLine`… de `apps/bot/src/commands/design.ts`) avec des **valeurs fictives**, puis dessinés dans une imitation du thème sombre de Discord (ordinateur 820 px, téléphone 390 px).

```bash
# depuis robrun/
node node_modules/tsx/dist/cli.mjs tools/zobbot-preview/build-messages.cts   # → tools/reports/zobbot/messages.json (134 messages)
cd tools && node zobbot-preview/render.mjs                                     # → docs/captures-zobbot/*.png (9 planches × 2 formats)
```

Contenu : les **26 automatisations** (style recommandé par groupe : Finances, Membres, Opérations, Jeu, Technique), les **5 styles** pour deux automatisations représentatives, deux variantes (rôle mentionné, mode anonymisé), deux messages de commande assemblés avec les briques de design. Date fixe (2027-01-15) : galerie reproductible. Le rendu refuse toute requête réseau (`page.route`), le texte est échappé avant mise en forme (aucun HTML injecté).

## Ce que l'aperçu garantit
- Le texte et la structure (titre, champs, pied, bouton de lien) sont ceux que le bot enverrait pour ces données d'exemple.
- Limites vérifiées dans la documentation Discord locale (`/home/user/discord/discord-api-docs/developers/resources/message.mdx`) : titre 256, description 4096, 25 champs, nom de champ 256, valeur 1024, pied 2048, auteur 256 ; un bouton de lien exige `url` et n'envoie aucune interaction (`components/reference.mdx`). Le code applique des bornes plus strictes (description 3000, valeur 700, 6000 caractères au total).

## Différences avec le vrai Discord (à ne jamais ignorer)
| Sujet | Aperçu | Discord réel |
| --- | --- | --- |
| Police | Helvetica/Arial | « gg sans » (largeurs et retours à la ligne légèrement différents) |
| Emojis | emojis du système du navigateur | Twemoji ; aspect différent |
| Mentions | pastille générique `@rôle` / `@membre` | nom réel du rôle ou du membre, couleur du rôle ; notification réelle |
| Horodatage | « Aujourd'hui à 19:30 » fixe | horodatage relatif/local de l'utilisateur |
| Champs en ligne | grille 3 colonnes (2 sur téléphone) | règles propres à Discord (3 maximum, dépend de la largeur de l'application) |
| Markdown | gras, italique, code, citation, lien masqué | davantage (spoilers, titres, listes, blocs de code colorés, liens automatiques) |
| Largeur de l'embed | 520 px ordinateur / 308 px téléphone | variable selon fenêtre et application |
| Avatar d'El Zobbot | pastille « EZ » | image du bot réelle |
| Boutons | grisé, icône ↗ | style et interactions réels ; bouton de lien désactivé si l'URL est invalide |
| Thème clair, densité compacte, accessibilité (lecteur d'écran) | non simulés | existent |

Une validation visuelle dans un vrai serveur reste nécessaire (`docs/RECETTE-DISCORD-REEL.md`) ; cet atelier ne la remplace pas.

## Constats de l'aperçu
- Téléphone : la jauge `▰▰▰▱▱▱` suivie de « 64 % » peut passer à la ligne en champ en ligne ; à surveiller dans le vrai Discord (envisager la jauge seule dans le champ).
- Le style « Alerte urgente » reprend un ton d'urgence (« tout le monde se prépare ! ») même pour une alerte d'ouverture programmée : à choisir seulement quand l'administrateur le veut.

## Galerie
`docs/captures-zobbot/` : `groupe-<groupe>-ordinateur|telephone.png`, `styles-<automatisation>-ordinateur|telephone.png`.
