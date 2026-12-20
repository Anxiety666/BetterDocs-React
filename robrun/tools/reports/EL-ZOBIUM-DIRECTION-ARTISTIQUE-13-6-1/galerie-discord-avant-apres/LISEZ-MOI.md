# Galerie Discord avant/après — phase 13.6.1

Messages construits par les VRAIS constructeurs du cœur et du bot, aux valeurs fictives, rendus dans une imitation locale du thème
sombre de Discord (ordinateur et téléphone). **Aucun message n'a été envoyé à Discord.**

- `avant/` : site en http (aucune vignette, message strictement identique à celui d'avant la phase).
- `apres/` : site en https, vignette d'icône premium d'univers (finances → banque, membres → QG, opérations → opérations, jeu → LIVE,
  technique → INTELLIGENCE ; annonces et rappels → cloche ; départ → wipe). Les embeds d'erreur du bot reçoivent `erreur-verrou`,
  `erreur-introuvable` ou `erreur-serveur`.

Régénération : `ZOBBOT_OUT=… ZOBBOT_SITE=http://… node node_modules/tsx/dist/cli.mjs tools/zobbot-preview/build-messages.cts`, puis, depuis
`tools/`, `ZOBBOT_DIR=… ZOBBOT_GALLERY=… node zobbot-preview/render.mjs`. Ce n'est pas le rendu officiel de Discord.
