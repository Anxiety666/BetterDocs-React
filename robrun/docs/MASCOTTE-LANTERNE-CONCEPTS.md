# El Zobbot — concepts de mascotte « lanterne de signalisation » (phase 12.9.4)

Statut : **concepts écrits uniquement, aucune image générée, aucune dépense** (budget cumulé inchangé). Un concept n'est retenu qu'après validation artistique ; la génération éventuelle passerait par `tools/imagegen` (vrais modèles d'image, jamais de SVG/Canvas).

Point de départ visuel : la scène ZOBIUM LIVE (`assets/illustrations/originaux/live.jpg`) montre déjà une lanterne industrielle allumée sur un bureau ; la lanterne est l'objet-signal du clan (« elle veille, elle prévient »). Aucun équipement du jeu n'est représenté : objet original, jamais présenté comme un élément officiel de ROB RUN.

Règles communes : silhouette lisible à 32 px (avatar, pied d'embed), un seul verre éclairé, palette EL ZOBIUM (acier sombre, rouge signal `#c0392b`, ambre), pas de visage humanoïde, pas de texte dans l'image.

## Concept A — « Le Veilleur » (recommandé)
Lanterne tempête en acier, cage de protection, verre ambre. Un « œil » = la flamme/ampoule centrale. États par couleur du verre : ambre (normal), rouge (alerte), turquoise (information du jeu LIVE), éteinte (désactivé).
Usage : avatar du bot, pastille d'en-tête des embeds, icône de pied d'embed (rendu 16–24 px).
Prompt (FLUX.2 Pro, si validé) : *« Studio product shot of an original industrial storm lantern, dark steel cage, amber glass, soft warm glow, matte black background, no text, no logo, centred, high detail »*.

## Concept B — « Le Phare de poste » (balise de relais)
Balise cylindrique compacte à lentille de Fresnel rouge, support boulonné ; rappelle le poste de relais radio de ZOBIUM LIVE. Se prête aux annonces d'ouverture de serveur (faisceau).
Usage : bannière fine des alertes (ouverture imminente, retraits inhabituels).
Prompt : *« Original industrial signal beacon with a red Fresnel lens, bolted steel base, dusk light, plain dark background, no text »*.

## Concept C — « La Lampe-tempête de l'état-major »
Lanterne plus petite et plus « bureau d'analyste », verre vert (lampe de bureau de ZOBIUM INTELLIGENCE) : réponses de l'assistant et résumés.
Usage : médaillon des réponses ZOBIUM INTELLIGENCE.

## Déclinaison sobre sans image
Version typographique/emoji déjà utilisée par `commands/design.ts` : conserver 🔦 ou 🏮 en repli dans les embeds ; aucune image décorative ajoutée aux embeds (poids et lisibilité).

## Décision attendue
Choisir A, B ou C (ou une combinaison) : coût estimé d'une génération FLUX.2 Pro mesurée ≈ 0,034 pollen par variante ; marge restante sous le plafond de sécurité ≈ 0,25 pollen.
