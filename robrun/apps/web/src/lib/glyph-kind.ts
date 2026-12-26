import individualMap from './glyph-individual.json';

/** slug d'objet -> illustration individuelle originale (13.7.2). */
const INDIVIDUAL_ART: Record<string, string> = individualMap;
export const INDIVIDUAL_ART_IDS: readonly string[] = Object.values(INDIVIDUAL_ART);

/** Classe d'illustration ORIGINALE d'un objet (voir `components/ui/glyphs.tsx`) : fonction pure, testable sans rendu. */
export type GlyphKind =
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'sniper'
  | 'car'
  | 'helicopter'
  | 'ammo'
  | 'grenade'
  | 'armor'
  | 'helmet'
  | 'bag'
  | 'medical'
  | 'key'
  | 'tool'
  | 'cargo'
  | 'evidence'
  | 'trophy'
  | 'bottle'
  | 'cog'
  | 'drug'
  | 'cash'
  | 'chip'
  | 'phone'
  | 'jewel'
  | 'crate'
  | 'kit'
  | 'cabinet'
  | 'house'
  | 'workbench'
  | 'padlock'
  | 'generic';

/** Associe le type brut d'une fiche (anglais ou français) à une silhouette. */
export function glyphKindOf(type: string | null | undefined, category?: string | null): GlyphKind {
  // Le type précis d'abord (« Ammo », « Grenade »), la catégorie seulement à défaut : « ammo-grenades » contient les deux mots.
  const byType = classify(type);
  return byType !== 'generic' ? byType : classify(category);
}

function classify(raw: string | null | undefined): GlyphKind {
  const t = (raw ?? '').toLowerCase();
  if (/(grenade)/.test(t)) return 'grenade';
  if (/(ammo|munition)/.test(t)) return 'ammo';
  if (/(helmet|casque)/.test(t)) return 'helmet';
  if (/(armor|armour|armure|gilet|vest|protection)/.test(t)) return 'armor';
  if (/(bag|sac\b|pouch|backpack)/.test(t)) return 'bag';
  if (/(medic|injector|painkill|afak|médic|pharma)/.test(t)) return 'medical';
  if (/(cargo|manifest|feuille)/.test(t)) return 'cargo';
  if (/(evidence|preuve)/.test(t)) return 'evidence';
  if (/(padlock|security|raid|sécurité)/.test(t)) return 'padlock';
  if (/(workbench|établi|etabli)/.test(t)) return 'workbench';
  if (/(structure|fence|garage|house|maison|clôture|cloture)/.test(t)) return 'house';
  if (/(furniture|meuble|mobilier)/.test(t)) return 'cabinet';
  if (/(\bkey|clé|clef|access)/.test(t)) return 'key';
  if (/(tool|outil|drill|foreuse)/.test(t)) return 'tool';
  if (/(car part|car upgrade|pièce|amélioration|upgrade)/.test(t)) return 'cog';
  if (/(drug|drogue)/.test(t)) return 'drug';
  if (/(alcohol|tobacco|alcool|tabac)/.test(t)) return 'bottle';
  if (/(casino|chip|jeton)/.test(t)) return 'chip';
  if (/(cash|argent liquide|billet)/.test(t)) return 'cash';
  if (/(electronic|phone|électron)/.test(t)) return 'phone';
  if (/(jewel|bijou)/.test(t)) return 'jewel';
  if (/(collectible|collection)/.test(t)) return 'trophy';
  if (/(gear|équipement)/.test(t)) return 'kit';
  if (/(goods|marchandise)/.test(t)) return 'crate';
  if (/(smg|mitrailleur)/.test(t)) return 'smg';
  if (/(assault|assaut|rifle|fusil)/.test(t) && !/(pompe|sniper)/.test(t)) return 'rifle';
  if (/(shotgun|pompe)/.test(t)) return 'shotgun';
  if (/(sniper|marksman|tireur)/.test(t)) return 'sniper';
  if (/(pistol|pistolet|handgun)/.test(t)) return 'pistol';
  if (/(heli|hélico)/.test(t)) return 'helicopter';
  if (/(car|voiture|vehicle|véhicule)/.test(t)) return 'car';
  return 'generic';
}

/**
 * Illustrations raster ORIGINALES de CLASSE (phase 13.7, générées par IA, génériques et temporaires) : jamais l'image d'un objet précis.
 * Plusieurs styles par classe pour éviter la répétition ; le style est choisi de façon stable par `seed` (identifiant de la fiche).
 */
export const GLYPH_ART: Partial<Record<GlyphKind, readonly string[]>> = {
  pistol: ['arme-pistolet-compact', 'arme-pistolet-lourd', 'arme-pistolet-service'],
  smg: ['arme-pm-compact', 'arme-pm-pdw', 'arme-pm-lourd', 'arme-pm-crosse'],
  rifle: ['arme-fusil-standard', 'arme-fusil-bullpup', 'arme-fusil-mitrailleuse', 'arme-fusil-carabine'],
  shotgun: ['arme-pompe-classique', 'arme-pompe-tactique'],
  sniper: ['arme-tireur-culasse'],
  grenade: ['arme-grenade'],
  ammo: ['arme-munitions'],
  car: ['objet-voiture', 'objet-pickup', 'objet-camion'],
  helicopter: ['objet-helicoptere'],
  armor: ['objet-armure'],
  helmet: ['objet-casque'],
  bag: ['objet-sac'],
  medical: ['objet-medical'],
  key: ['objet-cle'],
  tool: ['objet-outil'],
  cargo: ['objet-cargaison'],
  evidence: ['objet-preuve'],
  trophy: ['objet-trophee'],
  bottle: ['objet-bouteille', 'objet-whisky', 'objet-vin'],
  cog: ['objet-piece-vehicule'],
  drug: ['objet-drogue'],
  cash: ['objet-liasse'],
  chip: ['objet-jeton'],
  phone: ['objet-electronique'],
  jewel: ['objet-bijou'],
  crate: ['objet-caisse'],
  kit: ['objet-equipement'],
  cabinet: ['objet-meuble'],
  workbench: ['objet-etabli'],
  padlock: ['objet-cadenas'],
  house: ['objet-entrepot'],
};

/**
 * Affinage par identifiant de fiche (phase 13.7) : une illustration plus précise que celle de la classe quand le nom le permet.
 * Toujours générique (jamais l'image de l'objet) ; première règle qui correspond à la classe ET à l'identifiant.
 */
const SLUG_ART: readonly (readonly [GlyphKind, RegExp, string])[] = [
  // Une silhouette par famille d'arme (le suffixe -mkN est ignoré) : 17 familles, 17 illustrations génériques distinctes.
  ['rifle', /^rc-5-56/, 'arme-fusil-ar'],
  ['rifle', /^drm-14/, 'arme-fusil-combat'],
  ['rifle', /^star-h/, 'arme-fusil-bullpup'],
  ['rifle', /^sr-reaper/, 'arme-fusil-tireur'],
  ['rifle', /^kl-545/, 'arme-fusil-standard'],
  ['rifle', /^lm-249/, 'arme-fusil-mitrailleuse'],
  ['smg', /^cb45/, 'arme-pm-compact'],
  ['smg', /^jp-7/, 'arme-pm-machine-pistol'],
  ['smg', /^mc-10/, 'arme-pm-minuscule'],
  ['smg', /^pdw90/, 'arme-pm-bullpup'],
  ['smg', /^ap-scalar/, 'arme-pm-moderne'],
  ['shotgun', /^harris-500/, 'arme-pompe-classique'],
  ['shotgun', /^tag-12k/, 'arme-pompe-combat'],
  ['shotgun', /^ordr-12/, 'arme-pompe-double'],
  ['pistol', /^dp-9/, 'arme-pistolet-service'],
  ['pistol', /^lbr-44/, 'arme-pistolet-compact'],
  ['pistol', /^vulture-50/, 'arme-pistolet-lourd'],
  // Véhicules : une silhouette par modèle.
  ['car', /^fukurou/, 'objet-coupe-sport'],
  ['car', /^longhorn-van/, 'objet-van'],
  ['car', /^royal-e/, 'objet-berline-luxe'],
  ['car', /^royal-j/, 'objet-suv'],
  ['car', /^longhorn-titan/, 'objet-camion'],
  ['car', /^longhorn-wild/, 'objet-pickup'],
  ['car', /^buletti/, 'objet-voiture'],
  ['key', /safe-key/, 'objet-cle-coffre'],
  ['key', /id-card/, 'objet-badge-id'],
  ['key', /yacht/, 'objet-cle-yacht'],
  ['tool', /lockpick/, 'objet-crochets'],
  ['tool', /drill/, 'objet-perceuse'],
  ['tool', /code-tablet/, 'objet-tablette-code'],
  ['tool', /usb/, 'objet-outil-usb'],
  ['tool', /badge/, 'objet-insigne'],
  ['tool', /cutter/, 'objet-coupe-boulons'],
  ['tool', /radio/, 'objet-radio'],
  ['tool', /key/, 'objet-cle-coffre'],
  ['bottle', /fine-wine|rosefield|velvet/, 'objet-vin'],
  ['bottle', /krystal|severka|diamond|omega|eclipse/, 'objet-vodka'],
  ['bottle', /pirate|jaguar|pocket|king|amber|forester|alcohol/, 'objet-whisky'],
  ['cog', /stereo|dashcam/, 'objet-autoradio'],
  ['cog', /cargo-rack|trunk-bags/, 'objet-porte-bagages'],
  ['bag', /pouch/, 'objet-sacoche'],
  ['bag', /sports/, 'objet-sac-sport'],
  ['armor', /steel-plate/, 'objet-plaque-acier'],
  ['armor', /light-body/, 'objet-gilet-leger'],
  ['jewel', /earring/, 'objet-boucles'],
  ['jewel', /necklace/, 'objet-collier'],
  ['jewel', /-ring$|^ring/, 'objet-bague'],
  ['crate', /perfume/, 'objet-parfum'],
  ['crate', /lighter/, 'objet-briquet'],
  ['workbench', /freezer/, 'objet-congelateur'],
  ['workbench', /engine|pump|fan/, 'objet-moteur-industriel'],
  ['trophy', /disc/, 'objet-disque-or'],
  ['cabinet', /rack/, 'objet-etagere'],
  ['cabinet', /nightstand/, 'objet-table-de-nuit'],
  ['house', /fence|barbed/, 'objet-cloture'],
  ['house', /title|deed|eviction|wallet/, 'objet-titre-foncier'],
  ['house', /laborator|grow-room|contraband/, 'objet-laboratoire'],
  ['trophy', /painting|picture/, 'objet-tableau'],
  ['trophy', /statue|figure|totem|maiden|pitcher/, 'objet-statuette'],
  ['trophy', /card|deck|disc/, 'objet-cartes'],
  ['trophy', /comic|magazine/, 'objet-bande-dessinee'],
  ['cog', /turbo|ecu|intercooler|rotor|steering|engine|spark|compressor/, 'objet-piece-moteur'],
  ['cog', /dice|freshener|perfume|keychain|bobblehead|plush|stereo|dashcam|emblem|headlight/, 'objet-accessoire-auto'],
  ['kit', /binocular|rangefinder|thermal|compass|sensor|gyroscope|chronograph|ballistic|drone/, 'objet-optique'],
  ['kit', /stove|flashlight|multitool|carabiner|ration/, 'objet-camping'],
  ['kit', /gun-|gunpowder|cleaning|grease/, 'objet-entretien-arme'],
  ['crate', /perfume|lighter|toaster|hairdryer|condom/, 'objet-produit-conso'],
  ['crate', /gift|parcel|matryoshka|case|box/, 'objet-cadeau'],
  ['phone', /laptop|graphics-card|station/, 'objet-ordinateur'],
  ['phone', /console/, 'objet-console'],
  ['phone', /headphone/, 'objet-casque-audio'],
  ['phone', /camera/, 'objet-appareil-photo'],
  ['jewel', /watch/, 'objet-montre'],
  ['jewel', /case|ring|necklace|earring|egg/, 'objet-gemme'],
  ['jewel', /bar/, 'objet-lingot'],
  ['workbench', /reactor|freezer|converter|evaporator|engine|pump|fan|lift|cutter|grow|lab/, 'objet-machine-labo'],
  ['cabinet', /safe/, 'objet-coffre-fort'],
  ['medical', /vial|ampule|medication|microscope|loupes|monitor|glucometer|thermometer|ophthalmoscope/, 'objet-flacon'],
  ['padlock', /fuse|alarm|jammer|decoder/, 'objet-circuit'],
  ['padlock', /wire/, 'objet-barbele'],
  ['bottle', /cigar/, 'objet-cigares'],
  ['drug', /brick|package|powder|leaves/, 'objet-sachet'],
  ['key', /card|access|pass/, 'objet-carte-acces'],
];

/**
 * Armurerie (phase 13.7.1) : UNE illustration originale par arme (46), même silhouette pour les niveaux d'une famille mais finition propre à chaque niveau
 * (Mk1 acier et noir mat, Mk2 vert olive et laiton, Mk3 noir et or gravé). Identifiants `arme-<famille>-mk<n>` ; toujours génériques, jamais des images du jeu.
 */
export const ARMORY_FAMILIES: Readonly<Record<string, readonly number[]>> = {
  'rc-5-56': [1, 2, 3],
  'drm-14': [1, 2, 3],
  'star-h': [1, 2, 3],
  'sr-reaper': [1, 2, 3],
  'kl-545': [1, 2, 3],
  'lm-249': [2],
  cb45: [1, 2, 3],
  'jp-7': [1, 2, 3],
  'mc-10': [1, 2, 3],
  pdw90: [1, 2, 3],
  'ap-scalar': [1, 2, 3],
  'harris-500': [1, 2, 3],
  'tag-12k': [1, 2, 3],
  'ordr-12': [1, 2, 3],
  'dp-9': [1, 2],
  'lbr-44': [1, 2],
  'vulture-50': [1, 2],
};
export const ARMORY_ART: readonly string[] = Object.entries(ARMORY_FAMILIES).flatMap(([f, mks]) => mks.map((m) => `arme-${f}-mk${m}`));
const ARMORY_SET = new Set(ARMORY_ART);

/**
 * Objets (phase 13.7.1) : illustrations propres aux objets que la classe confondait (une armure légère et une armure de bastion, un vaccin et un microscope…).
 * Première règle qui correspond à la classe ET à l'identifiant ; une liste = petite série numérotée, variante choisie de façon stable. Toujours génériques.
 */
export const SLUG_ART_131: readonly (readonly [GlyphKind, RegExp, string | readonly string[]])[] = [
  ['armor', /^medium-body-armor/, 'objet-armure-moyenne'],
  ['armor', /^assault-body-armor/, 'objet-armure-assaut'],
  ['armor', /^heavy-body-armor/, 'objet-armure-lourde'],
  ['armor', /^bastion-body-armor/, 'objet-armure-bastion'],
  ['kit', /^k9-body-armor/, 'objet-armure-chien'],
  ['kit', /^portable-ew-system/, 'objet-equipement-guerre-electronique'],
  ['kit', /^weapon-parts/, 'objet-pieces-arme'],
  ['cog', /^jack$/, 'objet-cric'],
  ['cog', /^car-parts$/, 'objet-pieces-voiture'],
  ['cog', /royal-motors-emblem/, 'objet-emblem-voiture'],
  ['cog', /car-headlight/, 'objet-phare-voiture'],
  ['cog', /hanging-dice/, 'objet-des-retroviseur'],
  ['cog', /air-freshener|car-perfume/, 'objet-sapin-parfume'],
  ['cog', /racer-keychain/, 'objet-porte-cles-course'],
  ['cog', /bobblehead|plush-car-charm/, 'objet-bobblehead-chien'],
  ['cog', /dashcam/, 'objet-dashcam'],
  ['cog', /car-stereo/, 'objet-autoradio'],
  ['medical', /vial-with-vaccine|vial-with-rare-medicine/, 'objet-flacon-vaccin'],
  ['medical', /^medications|vial-with-supplements/, 'objet-flacon-complements'],
  ['medical', /vial-with-liquid|vial-with-illegal-drug/, 'objet-flacon-liquide'],
  ['medical', /ampule/, 'objet-ampoule'],
  ['medical', /painkillers/, 'objet-plaquette-pilules'],
  ['medical', /injector/, 'objet-seringue'],
  ['medical', /microscope/, 'objet-microscope'],
  ['medical', /glucometer/, 'objet-glucometre'],
  ['medical', /blood-pressure/, 'objet-tensiometre'],
  ['medical', /thermometer/, 'objet-thermometre'],
  ['bag', /versatile-pouch-[34]/, 'objet-sacoche-noire'],
  ['bag', /sports-bag-2/, 'objet-sac-sport-bleu'],
  ['bag', /sports-bag-3/, 'objet-sac-sport-rouge'],
  ['tool', /glass-cutter/, 'objet-coupe-verre'],
  ['tool', /sergeants-badge/, 'objet-insigne-sergent'],
  ['tool', /lieutenants-badge/, 'objet-insigne-lieutenant'],
  ['tool', /captains-badge/, 'objet-insigne-capitaine'],
  ['tool', /deposit-box-keys/, 'objet-cles-coffre-depot'],
  ['jewel', /(alon-gia|amina|sugi)-ring/, 'objet-bague-solitaire'],
  ['jewel', /(guddi|maffi)-ring/, 'objet-bague-emeraude'],
  ['jewel', /(alon-gia|guddi|maffi)-necklace/, 'objet-collier-perles'],
  ['jewel', /(refier|chipardi)-necklace/, 'objet-collier-diamants'],
  ['jewel', /(amina|guddi|sugi)-earrings/, 'objet-boucles-perles'],
  ['jewel', /(maffi|chipardi)-earrings/, 'objet-boucles-or'],
  ['jewel', /(pegiuet|consteran)-watch/, 'objet-montre-or'],
  ['jewel', /(pardin|nurdan)-watch/, 'objet-montre-sport'],
  ['jewel', /polex-watch/, 'objet-montre-acier'],
  ['jewel', /emerald-in-case/, 'objet-gemme-emeraude'],
  ['jewel', /ruby-in-case/, 'objet-gemme-rubis'],
  ['key', /^safe-key-/, ['objet-cle-coffre', 'objet-cle-coffre-laiton', 'objet-cle-coffre-noire', 'objet-cle-coffre-argent']],
  ['key', /^room-key-/, ['objet-cle', 'objet-cle-chambre-etiquette', 'objet-cle-chambre-ancienne']],
  ['key', /^keycard-/, ['objet-carte-acces', 'objet-carte-acces-bleue', 'objet-carte-acces-rouge', 'objet-carte-acces-doree']],
  ['padlock', /electronic-fuse/, 'objet-fusible'],
  ['padlock', /alarm-system/, 'objet-alarme'],
  ['padlock', /jammer/, 'objet-brouilleur'],
  ['padlock', /decoder/, 'objet-decodeur'],
  ['workbench', /chemical-reactor/, 'objet-reacteur-chimique'],
  ['workbench', /grow-table/, 'objet-table-culture'],
  ['workbench', /car-lift/, 'objet-pont-elevateur'],
  ['workbench', /laboratory-scales/, 'objet-balance-labo'],
  ['cog', /^(improved-|high-performance-)?ecu$/, 'objet-calculateur-boite'],
  ['cog', /turbo-kit/, 'objet-turbo'],
  ['cog', /brake-rotor|racing-rotor/, 'objet-disque-frein'],
  ['cog', /steering-wheel/, 'objet-volant'],
  ['cog', /spark-plugs/, 'objet-bougies'],
  ['kit', /binoculars/, 'objet-jumelles'],
  ['kit', /thermal-imager/, 'objet-imageur-thermique'],
  ['kit', /modern-compass/, 'objet-boussole'],
  ['kit', /multitool/, 'objet-multi-outil'],
  ['kit', /stove/, 'objet-rechaud'],
  ['kit', /powerful-flashlight/, 'objet-lampe-torche'],
  ['kit', /carabiner/, 'objet-mousqueton'],
  ['kit', /gun-grease/, 'objet-graisse-arme'],
  ['kit', /gunpowder-kit/, 'objet-kit-poudre'],
];

/** Choix stable (FNV-1a + mélange) d'un élément de liste selon l'identifiant de la fiche, suffixe de niveau ignoré. */
function pickStable<T>(list: readonly T[], slug: string): T | null {
  let h = 2166136261;
  for (const c of slug.replace(/-mk\d+$/, '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return list[h % list.length] ?? null;
}

/** Identifiant de l'illustration d'une classe (style stable selon `seed`), ou `null` : on garde alors la silhouette au trait. */
export function glyphArtId(kind: GlyphKind, seed?: string | null): string | null {
  const slug = (seed ?? '').toLowerCase();
  const weapon = `arme-${slug}`;
  if (ARMORY_SET.has(weapon)) return weapon;
  // 13.7.2 : illustration individuelle (une par objet partageant jusque-là le visuel d'un autre).
  const own = INDIVIDUAL_ART[slug];
  if (own) return own;
  const fine = SLUG_ART_131.find(([k, re]) => k === kind && re.test(slug));
  if (fine) return typeof fine[2] === 'string' ? fine[2] : pickStable(fine[2], slug);
  const refined = SLUG_ART.find(([k, re]) => k === kind && re.test(slug));
  if (refined) return refined[2];
  const list = GLYPH_ART[kind];
  if (!list?.length) return null;
  return pickStable(list, slug);
}
