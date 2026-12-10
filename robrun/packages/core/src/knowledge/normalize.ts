import { MAX_QUERY } from './constants';

/** Minuscules, sans accents ni ponctuation : forme sur laquelle la base cherche (même fonction à l'écriture et à la lecture). */
export function fold(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Synonymes français/anglais courants : une requête sur l'un trouve aussi les autres (groupes d'équivalence, formes sans accent). */
const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['cle', 'cles', 'clef', 'key', 'keys', 'carte'],
  ['arme', 'armes', 'weapon', 'weapons', 'gun'],
  ['braquage', 'braquages', 'heist', 'heists', 'cambriolage'],
  ['vehicule', 'vehicules', 'voiture', 'car', 'vehicle'],
  ['sac', 'sacs', 'bag', 'bags', 'backpack'],
  ['munition', 'munitions', 'ammo', 'cartouche'],
  ['gilet', 'armure', 'armor', 'protection'],
  ['coffre', 'coffrefort', 'safe'],
  ['prix', 'price', 'cout', 'cost'],
  ['vente', 'revente', 'sell', 'vendre'],
  ['achat', 'acheter', 'buy'],
  ['fusil', 'rifle'],
  ['pistolet', 'pistol', 'handgun'],
  ['drogue', 'drogues', 'drug', 'drugs'],
  ['medicament', 'soin', 'medicine', 'heal'],
  ['butin', 'loot'],
  ['argent', 'cash', 'money'],
  ['banque', 'bank'],
  ['bijou', 'bijoux', 'jewelry'],
  ['police', 'cop', 'flic'],
  ['prison', 'jail'],
  ['debutant', 'beginner', 'novice'],
  ['avance', 'expert', 'advanced'],
  ['base', 'maison', 'house'],
  ['amelioration', 'upgrade', 'tuning'],
  ['recherche', 'research'],
  ['cle usb', 'usb'],
];
const BY_WORD = new Map<string, readonly string[]>();
for (const g of SYNONYM_GROUPS)
  for (const w of g)
    if (!w.includes(' '))
      BY_WORD.set(
        w,
        g.filter((x) => !x.includes(' ')),
      );

const STOP = new Set([
  'le',
  'la',
  'les',
  'un',
  'une',
  'des',
  'de',
  'du',
  'et',
  'ou',
  'en',
  'a',
  'au',
  'aux',
  'pour',
  'sur',
  'dans',
  'est',
  'que',
  'qui',
  'comment',
  'quoi',
  'ou',
  'the',
  'of',
  'to',
  'in',
  'is',
  'how',
]);

/** Mots utiles d'une requête, synonymes inclus (jamais de caractère autre que [a-z0-9] : sans risque pour to_tsquery). */
export function queryTerms(raw: string): { name: string; words: string[]; expanded: string[] } {
  const name = fold(raw.slice(0, MAX_QUERY * 2)).slice(0, MAX_QUERY);
  const words = name.split(' ').filter((w) => w.length > 0 && !STOP.has(w));
  const expanded = new Set<string>();
  for (const w of words) {
    expanded.add(w);
    for (const s of BY_WORD.get(w) ?? []) expanded.add(s);
  }
  return { name, words, expanded: [...expanded].slice(0, 24) };
}

export function buildSearchText(parts: (string | null | undefined | string[])[]): string {
  return fold(
    parts
      .flat()
      .filter((p): p is string => !!p)
      .join(' '),
  ).slice(0, 20000);
}
export const buildNameSearch = (nameEn: string, nameFr: string | null | undefined, synonyms: string[]): string =>
  fold([nameEn, nameFr ?? '', ...synonyms].join(' ')).slice(0, 600);
