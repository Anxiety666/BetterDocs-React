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
  ['braquage', 'braquages', 'braquer', 'heist', 'heists', 'robbery', 'holdup', 'cambriolage'],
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
  ['butin', 'loot', 'stolen', 'goods', 'marchandises', 'marchandise', 'receleur', 'fence'],
  ['argent', 'cash', 'money'],
  ['banque', 'bank'],
  ['bijou', 'bijoux', 'jewelry'],
  ['police', 'cop', 'flic'],
  ['prison', 'jail', 'evasion', 'evader', 'incarcere'],
  ['helicoptere', 'helicopteres', 'helicopter', 'helico'],
  ['armure', 'armures', 'armor', 'armour', 'gilet'],
  ['legere', 'leger', 'light'],
  ['plaque', 'plaques', 'plate', 'plates'],
  ['acier', 'steel'],
  ['foreuse', 'perceuse', 'drill'],
  ['lourde', 'lourd', 'heavy'],
  ['moyenne', 'moyen', 'medium'],
  ['sac', 'sacs', 'bag', 'bags', 'sacoche', 'pochette', 'pouch'],
  ['recruter', 'recrutement', 'recrute', 'rejoindre', 'inviter', 'invitation', 'integrer'],
  ['debutant', 'beginner', 'novice'],
  ['avance', 'expert', 'advanced'],
  ['base', 'maison', 'house'],
  ['amelioration', 'upgrade', 'tuning'],
  ['recherche', 'research'],
  ['cle usb', 'usb'],
  ['mort', 'mourir', 'meurt', 'meurs', 'death', 'die', 'dead', 'decede', 'perte', 'pertes', 'perd', 'perdre', 'perdu'],
  ['fuir', 'fuite', 'fuis', 'escape', 'echapper', 'evasion', 'poursuit', 'poursuite', 'poursuivre', 'chase'],
  ['blanchir', 'blanchiment', 'blanchis', 'laundering', 'launder', 'laundry'],
  ['cacher', 'cache', 'cachette', 'cachettes', 'hide', 'hiding'],
  ['policier', 'policiere', 'officer', 'agent'],
  ['pont', 'ponts', 'bridge', 'bridges'],
  ['superette', 'epicerie', 'convenience'],
  ['degats', 'degat', 'damage', 'dps', 'dmg'],
  ['portee', 'range'],
  ['cadence', 'firerate'],
  ['rapide', 'rapidite', 'vitesse', 'speed', 'fast'],
  ['meilleur', 'meilleure', 'best', 'top'],
  ['notoriete', 'wanted', 'infamy'],
  ['wipe', 'reset', 'remise', 'redemarrage', 'redemarrer', 'restart', 'reboot'],
  ['clan', 'clans', 'faction'],
  ['taxe', 'taxes', 'impot', 'tax'],
  ['troc', 'barter', 'echange', 'echanger'],
  ['camera', 'cameras', 'surveillance'],
  ['alarme', 'alarmes', 'alarm', 'alarms'],
  ['decodeur', 'decodeurs', 'decoder', 'decoders'],
  ['cargaison', 'cargaisons', 'cargo', 'fret'],
  ['galerie', 'gallery'],
  ['ouest', 'west'],
  ['nord', 'north'],
  ['sud', 'south'],
  ['centre', 'center', 'centre'],
  ['bijouterie', 'jewelry', 'joaillerie'],
  ['pharmacie', 'pharmacy'],
  ['armurerie', 'gun'],
  ['station', 'stations'],
  ['hotel', 'hotels'],
  ['manoir', 'mansion'],
  ['chalet', 'cottage'],
  ['commissariat', 'police'],
  ['hold', 'holdup'],
  ['gain', 'gains', 'rapporte', 'rapporter', 'profit', 'rentable'],
  ['menotte', 'menottes', 'handcuff', 'handcuffs', 'cuffs'],
  ['cooperation', 'cooperer', 'coop', 'multijoueur', 'multiplayer', 'amis', 'friends', 'equipe', 'team', 'groupe', 'group'],
  ['solo', 'seul', 'seule', 'alone', 'singleplayer'],
  ['voler', 'vole', 'vol', 'steal', 'theft', 'carjack'],
  ['reparer', 'repare', 'reparation', 'repair', 'repairs', 'fix'],
  ['sauvegarde', 'sauvegarder', 'conserver', 'garder', 'save', 'keep', 'persist', 'persiste'],
  ['serveur', 'serveurs', 'server', 'servers', 'region', 'regions'],
  ['cher', 'chere', 'cheap', 'cheapest', 'expensive', 'pricey'],
  ['argent', 'cash', 'money', 'fric', 'thune', 'sous', 'ble', 'oseille', 'pognon', 'dollars'],
  ['police', 'cop', 'flic', 'flics', 'cops', 'keufs'],
  ['arrete', 'arretes', 'arrestation', 'arrest', 'arrested', 'busted', 'menotte', 'menottes'],
  ['butin', 'loot', 'stolen', 'vole', 'voles', 'goods', 'marchandises', 'marchandise', 'receleur', 'fence'],
  ['lingot', 'lingots', 'gold', 'bullion'],
  ['balle', 'balles', 'bullet', 'bullets', 'munition', 'munitions', 'ammo', 'cartouche'],
  ['protege', 'proteger', 'protect'],
  ['redemarrage', 'redemarrer', 'restart', 'reboot', 'reinitialisation', 'wipe', 'reset', 'remise'],
  ['verrouille', 'verrouillee', 'locked', 'lock', 'crochetage', 'crocheter', 'lockpick'],
  ['lotissement', 'lotissements', 'housing', 'residence', 'residences', 'quartier'],
  ['interet', 'avantage', 'avantages', 'benefice', 'bonus', 'perk', 'utilite'],
  ['materiel', 'equipement', 'equipements', 'outils', 'outil', 'gear', 'kit', 'matos'],
  ['carte cle', 'keycard', 'badge'],
  ['perdre', 'perds', 'lose', 'lost', 'confisque', 'confisquer'],
  ['rendre', 'rends', 'reddition', 'surrender', 'abandonner', 'abandon'],
  ['disparaitre', 'disparait', 'disparaissent', 'expirer', 'expire', 'expirent', 'vanish', 'despawn'],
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
  'qu',
  'quest',
  'cest',
  'jai',
  'nest',
  'quand',
  'quel',
  'quelle',
  'quels',
  'quelles',
  'on',
  'il',
  'ce',
  'c',
  'j',
  'l',
  'd',
  's',
  'm',
  'me',
  'moi',
  'mon',
  'ma',
  'mes',
  'je',
  'tu',
  'faire',
  'fait',
  'sert',
]);

/** Mots utiles d'une requête, synonymes inclus (jamais de caractère autre que [a-z0-9] : sans risque pour to_tsquery). */
/** Formes équivalentes (synonymes FR/EN) d'un mot déjà sans accent ; vide si aucun groupe. */
export function synonymsOf(word: string): readonly string[] {
  return BY_WORD.get(word) ?? [];
}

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
