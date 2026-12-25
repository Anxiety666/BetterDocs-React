#!/usr/bin/env node
// Phase 13.7.1 — objets du catalogue : une illustration par objet (ou par petite série) là où une même image représentait des objets très différents.
// Écrit graphics-13-7-1-objets.json (tâches) et ../../apps/web/src/lib/glyph-art-131.ts n'est PAS généré ici : les règles vivent dans glyph-kind.ts (SLUG_ART_131).
// Aucun réseau, aucune dépense. Priorités : protections, véhicules (pièces), accessoires, médicaments, sacs, outils, objets de valeur, clés et cartes, ressources.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const J = [
  // — protections et équipements —
  ['armure-moyenne', 'a generic medium plate carrier vest in olive-drab fabric with two front magazine pouches, front view'],
  [
    'armure-assaut',
    'a generic tactical assault body armor with padded shoulder guards, many ammo pouches and a collar, tan and black, front view',
  ],
  ['armure-lourde', 'a generic heavy bulletproof vest with thick ceramic plates, neck collar and groin protector, dark grey, front view'],
  [
    'armure-bastion',
    'a generic elite fortress-grade body armor torso with layered steel plates and gold trim, heavy and imposing, front view',
  ],
  ['armure-chien', 'a generic tactical armor vest made for a dog, olive green with straps and a small handle on the back'],
  [
    'equipement-guerre-electronique',
    'a generic portable electronic warfare backpack unit, rugged case with two antennas and a small display panel',
  ],
  ['pieces-arme', 'a generic pile of firearm spare parts: a barrel, a bolt carrier, springs and screws on a small metal tray'],
  // — véhicules : pièces et accessoires —
  ['cric', 'a generic hydraulic car jack, red and steel'],
  ['pieces-voiture', 'a generic open cardboard crate with car spare parts: a piston, a filter and a belt'],
  ['emblem-voiture', 'a generic chrome car hood emblem badge on a small base, abstract shield shape without any letters'],
  ['phare-voiture', 'a generic round chrome car headlight with glass lens'],
  ['des-retroviseur', 'a generic pair of white fuzzy dice hanging on a cord'],
  ['sapin-parfume', 'a generic green tree-shaped car air freshener hanging on a string'],
  ['porte-cles-course', 'a generic racing keychain with a small chrome car-wheel charm and a key ring'],
  ['bobblehead-chien', 'a generic bobblehead figurine of a bulldog with a big head on a spring, dashboard toy'],
  ['dashcam', 'a generic compact dashboard camera with a suction mount and a small screen'],
  ['autoradio', 'a generic car stereo head unit with knobs and a small display, chrome and black'],
  // — médicaments et matériel médical —
  ['flacon-vaccin', 'a generic small glass vial with a rubber stopper filled with a pale blue liquid'],
  ['flacon-complements', 'a generic amber glass pill bottle with a white cap, filled with capsules'],
  ['flacon-liquide', 'a generic round glass flask with a cork, filled with a green liquid'],
  ['ampoule', 'a generic sealed glass ampoule with golden liquid, two ampoules lying side by side'],
  ['plaquette-pilules', 'a generic blister pack of pills, silver foil with white tablets'],
  ['seringue', 'a generic auto-injector pen, white and red, with a cap'],
  ['microscope', 'a generic laboratory microscope, metal and black'],
  ['glucometre', 'a generic handheld blood glucose meter with a small screen and a test strip'],
  ['tensiometre', 'a generic blood pressure monitor with a cuff and a digital display'],
  ['thermometre', 'a generic digital medical thermometer, slim white and blue'],
  // — sacs —
  ['sacoche-noire', 'a generic black tactical belt pouch with a zip and two straps'],
  ['sac-sport-bleu', 'a generic blue duffel sports bag with a shoulder strap'],
  ['sac-sport-rouge', 'a generic red and black gym bag with side pockets'],
  // — outils —
  ['coupe-verre', 'a generic glass cutter tool with a wooden handle and a small cutting wheel'],
  ['insigne-sergent', 'a generic police sergeant shield badge, silver, without any letters or numbers, with two stripes engraved'],
  ['insigne-lieutenant', 'a generic police lieutenant shield badge, silver and gold, without letters, with one bar engraved'],
  ['insigne-capitaine', 'a generic police captain shield badge, gold, without letters, with two bars and a star engraved'],
  ['cles-coffre-depot', 'a generic bunch of small deposit-box keys on a ring with numbered-free flat tags'],
  // — objets de valeur —
  ['bague-solitaire', 'a generic gold ring with a single large cut diamond'],
  ['bague-emeraude', 'a generic silver ring with an emerald stone and small diamonds around it'],
  ['collier-perles', 'a generic pearl necklace lying in a loop'],
  ['collier-diamants', 'a generic gold chain necklace with a teardrop diamond pendant'],
  ['boucles-perles', 'a generic pair of pearl drop earrings'],
  ['boucles-or', 'a generic pair of large gold hoop earrings'],
  ['montre-or', 'a generic luxury gold wrist watch with a leather strap, blank dial without numbers'],
  ['montre-sport', 'a generic sports chronograph steel wrist watch with a black rubber strap, blank dial'],
  ['montre-acier', 'a generic classic steel dress watch with a metal bracelet, blank dial'],
  ['gemme-emeraude', 'a generic cut emerald gemstone in an open velvet jewelry case'],
  ['gemme-rubis', 'a generic cut ruby gemstone in an open velvet jewelry case'],
  // — clés et cartes d'accès —
  ['cle-coffre-laiton', 'a generic heavy brass safe key with a round bow'],
  ['cle-coffre-noire', 'a generic modern black steel safe key with a deep serrated blade'],
  ['cle-coffre-argent', 'a generic silver cylinder safe key with a plastic head'],
  ['cle-chambre-etiquette', 'a generic hotel room key on a ring with a blank rectangular plastic tag'],
  ['cle-chambre-ancienne', 'a generic old iron skeleton key with an ornate bow'],
  ['carte-acces-bleue', 'a generic blue plastic access keycard with a magnetic stripe and a small chip, no text'],
  ['carte-acces-rouge', 'a generic red security keycard with a chip and a stripe, no text'],
  ['carte-acces-doree', 'a generic gold VIP access card with a chip, no text'],
  // — ressources et composants —
  ['fusible', 'a generic electronic fuse module, ceramic body with metal caps, on a small circuit board'],
  ['alarme', 'a generic wall-mounted alarm siren box with a red light on top'],
  ['brouilleur', 'a generic portable signal jammer, black box with three antennas and small LEDs'],
  ['decodeur', 'a generic electronic code decoder device with a keypad and a small screen'],
  ['reacteur-chimique', 'a generic small chemical reactor, stainless steel tank with valves and pipes'],
  ['table-culture', 'a generic indoor grow table with green plants under a purple grow lamp'],
  ['pont-elevateur', 'a generic two-post car lift, steel, raised'],
  ['balance-labo', 'a generic precision laboratory scale with a glass cover'],
  ['calculateur-boite', 'a generic ECU engine control module, black metal box with a connector'],
  ['turbo', 'a generic car turbocharger, polished metal snail housing'],
  ['disque-frein', 'a generic drilled car brake disc rotor with a red caliper'],
  ['volant', 'a generic leather sports steering wheel'],
  ['bougies', 'a generic set of four spark plugs'],
  ['jumelles', 'a generic pair of tactical binoculars, black rubber body'],
  ['imageur-thermique', 'a generic handheld thermal imaging camera with a small screen'],
  ['boussole', 'a generic military compass in a metal case, open lid'],
  ['multi-outil', 'a generic folding multitool pliers, stainless steel'],
  ['rechaud', 'a generic small portable camping gas stove with a pot'],
  ['lampe-torche', 'a generic heavy tactical flashlight, black aluminium'],
  ['mousqueton', 'a generic steel carabiner clip set'],
  ['graisse-arme', 'a generic tube and tin of gun grease with a brush'],
  ['kit-poudre', 'a generic gunpowder kit: a small powder scale, a funnel and a metal canister'],
];
const jobs = J.map(([id, sujet]) => ({
  id: `objet-${id}`,
  groupe: 'objets',
  format: 'icone',
  sujet: `${sujet}, one single object, whole object fully visible, centered`,
}));
fs.writeFileSync(
  path.join(HERE, 'graphics-13-7-1-objets.json'),
  JSON.stringify({ model: 'tongyi-mai/z-image-turbo', jobs }, null, 1) + '\n',
);
console.log(jobs.length, 'objets');
