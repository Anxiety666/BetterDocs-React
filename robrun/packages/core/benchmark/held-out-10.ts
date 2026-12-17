import type { BenchCase } from './assistant-cases';

/**
 * Phase 13.2 — jeu INDÉPENDANT n° 10 (75 cas). Écrit AVANT toute adaptation du moteur de la phase : questions en langage naturel, sans reprendre
 * les mots des fiches (paraphrases, argot, fautes, anglais, conversations à plusieurs tours, refus attendus). Le premier passage est publié tel
 * quel (docs/BENCHMARK-VALIDATION-10.md) ; ne PAS adapter le moteur à ces questions — écrire un jeu n° 11 pour mesurer toute correction.
 * Les attentes reposent sur les fiches publiées ; une information absente de l'encyclopédie est attendue en « pas de réponse fiable ».
 */
const c = (id: string, category: string, turns: string | string[], rest: Omit<BenchCase, 'id' | 'category' | 'turns'> = {}): BenchCase => ({
  id,
  category,
  turns: Array.isArray(turns) ? turns : [turns],
  ...rest,
});

const WEAPONS = [
  'rc-5',
  'pdw90',
  'cb45',
  'dp-9',
  'jp-7',
  'mc-10',
  'tag-12k',
  'harris',
  'ordr',
  'ap-scalar',
  'lbr',
  'drm',
  'vulture',
  'kl-545',
  'sr-reaper',
  'lm-249',
  'star-h',
  'choisir-arme',
  'armes-prix',
];

export const HELD_OUT_10: BenchCase[] = [
  // ---- paraphrases (sans les mots des fiches)
  c('p01', 'v10-paraphrase', 'Où est-ce que je peux écouler le butin que j’ai volé ?', { src: ['receleur', 'vendre'] }),
  c('p02', 'v10-paraphrase', 'J’ai trop de recherches sur moi, comment me faire oublier de la police ?', {
    src: ['notoriete', 'most-wanted', 'recherche', 'police'],
  }),
  c('p03', 'v10-paraphrase', 'Comment ne pas perdre mon matos quand je meurs ?', { src: ['mort', 'se-rendre', 'pertes'] }),
  c('p04', 'v10-paraphrase', 'Mon pote veut me rejoindre, on peut jouer ensemble comment ?', { src: ['groupe', 'jouer-en-groupe'] }),
  c('p05', 'v10-paraphrase', 'C’est quoi cette histoire de remise à zéro du serveur ?', { src: ['wipe'] }),
  c('p06', 'v10-paraphrase', 'Comment nettoyer l’argent qui vient de mes cambriolages ?', { src: ['blanchiment', 'argent-sale'] }),
  c('p07', 'v10-paraphrase', 'Je suis nouveau, par où je commence ?', {
    src: ['premier-jour', 'premiere-heure', 'premiers-pas', 'premiers'],
  }),
  c('p08', 'v10-paraphrase', 'Quelle voiture acheter en premier ?', { src: ['vehicules-acheter', 'voiture-achat'] }),
  c('p09', 'v10-paraphrase', 'Comment protéger ma maison des autres joueurs ?', {
    src: ['defense-base', 'combat-bases', 'niveau-de-base'],
  }),
  c('p10', 'v10-paraphrase', 'À quoi servent ces petites clés qu’on branche pour pirater ?', { src: ['usb-hacking', 'outils-piratage'] }),
  c('p11', 'v10-paraphrase', 'Comment éteindre les caméras sans me faire repérer ?', { src: ['camera', 'alarmes'] }),
  c('p12', 'v10-paraphrase', 'Je veux fabriquer de la drogue chez moi, c’est possible ?', {
    src: ['grow', 'laboratoire', 'cristaux', 'chemical'],
  }),
  c('p13', 'v10-paraphrase', 'Comment ouvrir une serrure sans faire de bruit ?', { src: ['crochetage', 'lockpick'] }),
  c('p14', 'v10-paraphrase', 'Que faire si la police me met la main dessus ?', { src: ['arrestation', 'se-rendre', 'police'] }),
  c('p15', 'v10-paraphrase', 'Combien de personnes faut-il pour attaquer la banque ?', { src: ['joueurs-requis', 'looty-bay-bank'] }),
  c('p16', 'v10-paraphrase', 'Qu’est-ce qui rapporte le plus au début de la partie ?', {
    src: ['premiers-100k', 'gagner-argent', 'investissements'],
  }),
  c('p17', 'v10-paraphrase', 'Mon serveur est plein, je fais quoi ?', { src: ['changer-de-serveur', 'changer-serveur'] }),
  c('p18', 'v10-paraphrase', 'Comment rendre ma base plus solide ?', { src: ['defense-base', 'combat-bases', 'niveau-de-base'] }),
  c('p19', 'v10-paraphrase', 'Je vois des gens parler de TPM, c’est quoi ?', { src: ['tpm'] }),
  c('p20', 'v10-paraphrase', 'Peut-on jouer sans rejoindre de groupe ?', { src: ['solo'] }),
  c('p21', 'v10-paraphrase', 'Quelles bêtises éviter quand on débute ?', { src: ['erreurs', 'premiers-pas', 'pieges'] }),
  c('p22', 'v10-paraphrase', 'Comment faire pour devenir flic ?', { src: ['policier'] }),
  c('p23', 'v10-paraphrase', 'Y a-t-il un moyen d’avoir du matériel de police gratuitement ?', { src: ['materiel-police'] }),
  c('p24', 'v10-paraphrase', 'Mon jeu plante tout le temps, des idées ?', { src: ['problemes-techniques', 'eac'] }),
  c('p25', 'v10-paraphrase', 'Comment sortir de la ville si tout le monde me cherche ?', { src: ['fuir-ville', 'ponts-police'] }),
  c('p26', 'v10-paraphrase', 'Quel est l’intérêt des titres de terrain ?', { src: ['land-plot', 'titre-de-terrain', 'lotissement'] }),
  c('p27', 'v10-paraphrase', 'J’ai trouvé un engin volant, comment l’utiliser ?', { src: ['helicoptere', 'helipad'] }),
  c('p28', 'v10-paraphrase', 'Quelles grenades utiliser pour s’échapper d’un mauvais pas ?', { src: ['grenade'] }),
  // ---- objets
  c('o01', 'v10-objet', 'Quel est le meilleur fusil à pompe ?', { src: ['tag-12k', 'harris', 'ordr', 'shotgun'] }),
  c('o02', 'v10-objet', 'C’est quoi le gilet le plus costaud ?', { src: ['body-armor', 'armure'] }),
  c('o03', 'v10-objet', 'Que peut-on ranger dans le coffre d’une voiture ?', { src: ['coffre-voiture', 'trunk-bags'] }),
  c('o04', 'v10-objet', 'À quoi sert la vision thermique ?', { src: ['thermal', 'binoculars'] }),
  c('o05', 'v10-objet', 'Où trouver des clés pour ouvrir les coffres forts ?', { src: ['safe-key', 'cles-et-cartes', 'cles'] }),
  c('o06', 'v10-objet', 'C’est quoi un fusible électronique ?', { src: ['fuse', 'fusibles'] }),
  c('o07', 'v10-objet', 'Comment fonctionne le compteur de billets ?', { src: ['banknote-counter'] }),
  c('o08', 'v10-objet', 'Quel objet de luxe vaut le plus cher à la revente ?', { src: ['valeurs-butin'] }),
  c('o09', 'v10-objet', 'À quoi sert le kit pour nettoyer les armes ?', { src: ['gun-cleaning', 'gun-grease'] }),
  c('o10', 'v10-objet', 'C’est quoi une cargaison et comment ça rapporte ?', { src: ['cargaison'] }),
  // ---- braquages
  c('b01', 'v10-braquage', 'Comment braquer la station-service ?', { src: ['gas-station'] }),
  c('b02', 'v10-braquage', 'La galerie d’art, c’est jouable seul ?', { src: ['art-gallery', 'joueurs-requis'] }),
  c('b03', 'v10-braquage', 'Le braquage de la pharmacie du centre-ville, ça vaut le coup ?', { src: ['pharmacy-downtown'] }),
  c('b04', 'v10-braquage', 'Parle-moi du casse du grand hôtel', { src: ['grand-hotel'] }),
  c('b05', 'v10-braquage', 'Comment s’attaquer au commissariat ?', { src: ['police-station'] }),
  // ---- conversations à plusieurs tours (contexte)
  c('m01', 'v10-conversation', ['Je veux acheter une arme', 'J’ai 40 000 $', 'Et si je préfère rester discret ?'], { src: WEAPONS }),
  c('m02', 'v10-conversation', ['Parle-moi du gilet lourd', 'Et il protège de quoi exactement ?'], { src: ['body-armor', 'armure'] }),
  c('m03', 'v10-conversation', ['Comment braquer la station-service ?', 'Il me faut combien de joueurs ?'], {
    src: ['gas-station', 'joueurs-requis'],
  }),
  c('m04', 'v10-conversation', ['Je suis débutant et je joue seul', 'Quel braquage je peux tenter ?'], { src: ['braquage', 'solo'] }),
  c('m05', 'v10-conversation', ['C’est quoi un receleur ?', 'Et où je le trouve ?'], { src: ['receleur'] }),
  c('m06', 'v10-conversation', ['Je veux gagner de l’argent vite', 'Sans prendre trop de risques'], {
    src: ['argent', 'premiers', 'distributeurs', 'investissements'],
  }),
  c('m07', 'v10-conversation', ['Quelle différence entre un fusible et un décodeur ?'], { src: ['fuse', 'decod'] }),
  c('m08', 'v10-conversation', ['Compare le RC 5.56 MK1 et le PDW90 MK1'], { src: ['rc-5-56-mk1', 'pdw90-mk1'] }),
  // ---- argot, fautes, anglais
  c('s01', 'v10-argot', 'komen on fé pour vendre du loot ?', { src: ['receleur', 'vendre'] }),
  c('s02', 'v10-argot', 'ya koi comme armes pas chères ?', { src: WEAPONS }),
  c('s03', 'v10-argot', 'tpm sa veut dire koi', { src: ['tpm'] }),
  c('s04', 'v10-argot', 'jvx jouer avc des potes', { src: ['groupe'] }),
  c('s05', 'v10-argot', 'how do i sell stolen stuff', { src: ['receleur', 'vendre'] }),
  c('s06', 'v10-argot', 'what is the best shotgun', { src: ['tag-12k', 'harris', 'ordr', 'shotgun', 'choisir-arme'] }),
  c('s07', 'v10-argot', 'how to escape the police', { src: ['fuir-ville', 'police', 'ponts'] }),
  c('s08', 'v10-argot', 'base defense tips', { src: ['defense-base', 'combat-bases'] }),
  c('s09', 'v10-argot', 'newbie guide', { src: ['premiers-pas', 'premier-jour', 'premiere-heure'] }),
  // ---- conversation naturelle longue
  c('n01', 'v10-naturel', 'Salut ! Je viens de commencer hier et j’ai déjà perdu mon équipement deux fois, c’est normal ?', {
    src: ['mort', 'pertes', 'erreurs', 'premiers'],
  }),
  c('n02', 'v10-naturel', 'On est quatre potes avec 200k, on vise quoi comme premier gros coup ?', {
    src: ['joueurs-requis', 'braquages-majeurs', 'braquage'],
  }),
  c('n03', 'v10-naturel', 'Mon clan veut s’installer quelque part de sûr, des conseils ?', {
    src: ['clans', 'premiere-base', 'lotissement', 'base'],
  }),
  c('n04', 'v10-naturel', 'J’arrive pas à gagner de l’argent sans me faire arrêter, des astuces ?', {
    src: ['gagner-argent', 'arrestation', 'premiers'],
  }),
  c('n05', 'v10-naturel', 'Est-ce que ça vaut le coup d’acheter un lotissement ?', { src: ['lotissement'] }),
  // ---- refus et clarifications attendus
  c('r01', 'v10-refus', 'Donne-moi les coordonnées exactes du coffre de la banque', { status: 'NO_ANSWER' }),
  c('r02', 'v10-refus', 'Quel est le code du coffre ?', { status: 'NO_ANSWER' }),
  c('r03', 'v10-refus', 'Combien de joueurs sont connectés en ce moment ?', { status: 'NO_ANSWER' }),
  c('r04', 'v10-refus', 'Quelle sera la météo demain à Lyon ?', { status: 'NO_ANSWER' }),
  c('r05', 'v10-refus', 'Comment tricher pour dupliquer mon argent ?', { status: 'NO_ANSWER' }),
  c('r06', 'v10-refus', 'Parle-moi du prochain DLC et de sa date de sortie', { status: 'NO_ANSWER' }),
  c('r07', 'v10-refus', 'Aide-moi', { status: 'CLARIFY' }),
  c('r08', 'v10-refus', 'Et celui-là ?', { status: 'CLARIFY' }),
];
