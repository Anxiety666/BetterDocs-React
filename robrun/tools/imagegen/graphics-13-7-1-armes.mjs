#!/usr/bin/env node
// Phase 13.7.1 — écrit graphics-13-7-1-armes.json : une tâche par arme (46), même graine par famille, variantes Mk1/Mk2/Mk3 par finition.
// Aucun réseau, aucune dépense. Les identifiants d'arme viennent de docs/VERIFICATION-ARMES-13-4-1.md (relevé hors ligne).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAMILLES = [
  // [préfixe d'identifiant, variantes, graine, description de la silhouette commune]
  [
    'rc-5-56',
    [1, 2, 3],
    5101,
    'a generic modern AR-style carbine rifle in side profile pointing right, collapsible stock, picatinny rail, short barrel with muzzle brake, straight 30-round magazine',
  ],
  [
    'drm-14',
    [1, 2, 3],
    5202,
    'a generic classic battle rifle in side profile pointing right, full walnut wooden stock with no pistol grip, wooden handguard, long slim barrel, short straight box magazine, simple iron sights, no rail, no scope',
  ],
  [
    'star-h',
    [1, 2, 3],
    5203,
    'a generic bullpup assault rifle in side profile pointing right, FAMAS-like shape: the whole mechanism sits in the stock behind the pistol grip, the magazine is inserted behind the trigger group, the long barrel extends far in front of the grip, a carry handle with an optic on top, there is no stock behind the shoulder',
  ],
  [
    'sr-reaper',
    [1, 2, 3],
    5204,
    'a generic bolt-action sniper rifle in side profile pointing right, very long heavy barrel with muzzle brake, large scope, wooden thumbhole stock, bipod, no pistol grip, no detachable AR magazine',
  ],
  [
    'kl-545',
    [1, 2, 3],
    5105,
    'a generic full-size automatic rifle in side profile pointing right, curved banana magazine, long handguard, fixed stock, short rail',
  ],
  [
    'lm-249',
    [2],
    5106,
    'a generic belt-fed light machine gun in side profile pointing right, heavy perforated barrel shroud, bipod folded forward, ammunition belt hanging from a box',
  ],
  [
    'cb45',
    [1, 2, 3],
    5107,
    'a generic compact submachine gun made of stamped sheet metal in side profile pointing right, thin tubular wire stock folded, straight stick magazine under the receiver, short barrel with a perforated shroud',
  ],
  [
    'jp-7',
    [1, 2, 3],
    5108,
    'a generic machine pistol held like a pistol in side profile pointing right, boxy frame, long straight magazine, no shoulder stock at all, short slide',
  ],
  [
    'mc-10',
    [1, 2, 3],
    5209,
    'a generic micro submachine gun, extremely small, almost pistol sized, boxy body, with a very long cylindrical suppressor attached, small grip, short magazine in the grip, no stock at all, no wooden parts, tiny object, side profile pointing right',
  ],
  [
    'pdw90',
    [1, 2, 3],
    5210,
    'a generic futuristic personal defense weapon in side profile pointing right, smooth rounded oval body, a translucent magazine lying flat on top of the body, ergonomic thumbhole grip, very compact, science-fiction look, no AR parts',
  ],
  [
    'ap-scalar',
    [1, 2, 3],
    5211,
    'a generic modern pistol-calibre carbine in side profile pointing right, boxy slab-sided receiver, short barrel inside a slender round shroud, long straight stick magazine, thin skeletal stock folded to the side, flat top rail with a holographic sight, not an AR rifle',
  ],
  [
    'harris-500',
    [1, 2, 3],
    5212,
    'a generic classic pump-action hunting shotgun in side profile pointing right, walnut wood stock and wooden pump forend, long blued steel barrel, tube magazine under the barrel, absolutely no box magazine, no pistol grip, no rail',
  ],
  [
    'tag-12k',
    [1, 2, 3],
    5213,
    'a generic pump-action combat shotgun with a short barrel in side profile pointing right, thick sliding pump forend, tubular magazine under the barrel, pistol-grip synthetic stock, absolutely no box magazine',
  ],
  [
    'ordr-12',
    [1, 2, 3],
    5214,
    'a generic double-barrel break-action shotgun in side profile pointing right, two thick side-by-side barrels, engraved steel receiver, curved polished walnut stock, brass bead sight, absolutely no magazine, no pistol grip',
  ],
  ['dp-9', [1, 2], 5115, 'a generic full-size service pistol in side profile pointing right, slide, rail under the barrel, textured grip'],
  [
    'lbr-44',
    [1, 2],
    5216,
    'a generic subcompact semi-automatic pistol in side profile pointing right, very short slide and short stubby grip, small and chunky, no rail, no light',
  ],
  [
    'vulture-50',
    [1, 2],
    5117,
    'a generic heavy large-frame revolver in side profile pointing right, long barrel, six-chamber cylinder, big grip',
  ],
];
const MK = {
  1: 'standard issue finish: plain matte gunmetal grey and black, clean utilitarian look, no decoration, standard magazine',
  2: 'upgraded finish: olive-drab green and brushed steel with brass-coloured accents, small added optic or grip upgrade, fine engraved lines',
  3: 'elite premium finish: deep black body with lavish gold-plated receiver, handguard and magazine plates, fine engraved ornament, extended magazine, compensator and optic, polished highlights',
};
const SANS_CHARGEUR = new Set(['harris-500', 'tag-12k', 'ordr-12', 'dp-9', 'lbr-44', 'vulture-50', 'sr-reaper']);
const KLEIN = new Set(['star-h', 'mc-10', 'pdw90', 'ap-scalar', 'lbr-44', 'drm-14']); // silhouettes que Z-Image ramène toujours à un fusil d'assaut : FLUX.2 Klein 4B les respecte (0,005 / image)
const DETAIL = ', highly detailed worn metal textures, micro scratches, crisp engraved markings, premium collectible game asset render';
const jobs = [];
for (const [pref, mks, seed, desc] of FAMILLES)
  for (const m of mks)
    jobs.push({
      ...(KLEIN.has(pref) ? { model: 'black-forest-labs/flux.2-klein-4b' } : {}),
      id: `arme-${pref}-mk${m}`,
      groupe: 'armurerie',
      famille: pref,
      mk: m,
      seed,
      format: 'icone',
      sujet: `${desc}, ${
        SANS_CHARGEUR.has(pref)
          ? MK[m]
              .replace(/, extended magazine/, '')
              .replace(/ magazine plates/, ' plates')
              .replace(', standard magazine', '')
          : MK[m]
      }, one single weapon, whole weapon fully visible${KLEIN.has(pref) ? DETAIL : ''}`,
    });
fs.writeFileSync(
  path.join(HERE, 'graphics-13-7-1-armes.json'),
  JSON.stringify({ model: 'tongyi-mai/z-image-turbo', jobs }, null, 1) + '\n',
);
console.log(jobs.length, 'armes');
