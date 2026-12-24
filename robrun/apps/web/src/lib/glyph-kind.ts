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
  bottle: ['objet-bouteille'],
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
};

/** Identifiant de l'illustration d'une classe (style stable selon `seed`), ou `null` : on garde alors la silhouette au trait. */
export function glyphArtId(kind: GlyphKind, seed?: string | null): string | null {
  const list = GLYPH_ART[kind];
  if (!list?.length) return null;
  let h = 0;
  for (const c of (seed ?? '').toLowerCase().replace(/-mk\d+$/, '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length] ?? null;
}
