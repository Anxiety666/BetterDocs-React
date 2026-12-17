import type { BenchCase } from './assistant-cases';

/**
 * Phase 13.2 — jeu INDÉPENDANT n° 11. Écrit APRÈS les corrections de la phase (second avis sémantique, garde « entrée vague ») et sans lire
 * leurs réglages : il mesure ces corrections. Premier passage publié tel quel dans docs/BENCHMARK-VALIDATION-11.md ; ne pas adapter le moteur
 * à ces questions (écrire un jeu n° 12 pour mesurer toute correction suivante).
 */
const c = (id: string, category: string, turns: string | string[], rest: Omit<BenchCase, 'id' | 'category' | 'turns'> = {}): BenchCase => ({
  id,
  category,
  turns: Array.isArray(turns) ? turns : [turns],
  ...rest,
});

export const HELD_OUT_11: BenchCase[] = [
  // ---- paraphrases
  c('a01', 'v11-paraphrase', 'Je cherche à me faire un maximum de thunes rapidement, un conseil ?', {
    src: ['gagner-argent', 'premiers-100k'],
  }),
  c('a02', 'v11-paraphrase', 'Comment je peux jouer sans que les autres me voient sur mon stream ?', { src: ['streamer'] }),
  c('a03', 'v11-paraphrase', 'Y a-t-il moyen de changer de serveur sans tout perdre ?', { src: ['changer-de-serveur'] }),
  c('a04', 'v11-paraphrase', 'Quelles erreurs de débutant dois-je éviter ?', { src: ['erreurs-courantes'] }),
  c('a05', 'v11-paraphrase', 'Pourquoi ma partie bugue et se ferme ?', { src: ['problemes-techniques'] }),
  c('a06', 'v11-paraphrase', 'Je voudrais devenir flic dans le jeu, comment ?', { src: ['policier'] }),
  c('a07', 'v11-paraphrase', 'Comment faire pousser des plantes chez moi ?', { src: ['ferme', 'grow'] }),
  c('a08', 'v11-paraphrase', 'Comment échapper aux flics quand je suis recherché dans toute la ville ?', {
    src: ['fuir-ville', 'notoriete', 'most-wanted'],
  }),
  c('a09', 'v11-paraphrase', 'Qu’est-ce qui change chaque semaine dans le jeu ?', { src: ['cycle-semaine'] }),
  c('a10', 'v11-paraphrase', 'Comment déménager ma planque ailleurs ?', { src: ['deplacer-base'] }),
  c('a11', 'v11-paraphrase', 'Que faire avant que le serveur soit remis à zéro ?', { src: ['wipe'] }),
  c('a12', 'v11-paraphrase', 'Comment faire de la contrebande ?', { src: ['contrebande'] }),
  c('a13', 'v11-paraphrase', 'Pourquoi je me fais bannir, quelles sont les règles ?', { src: ['regles-et-bannissement'] }),
  c('a14', 'v11-paraphrase', 'Quelles sont les taxes sur les terrains ?', { src: ['taxes', 'lotissement', 'titre-de-terrain'] }),
  c('a15', 'v11-paraphrase', 'Comment transporter une cargaison en camion ?', { src: ['cargaison'] }),
  c('a16', 'v11-paraphrase', 'Que me donne une collection complète ?', { src: ['collections'] }),
  // ---- objets et braquages
  c('o01', 'v11-objet', 'Parle-moi du gilet d’assaut', { src: ['assault-body-armor'] }),
  c('o02', 'v11-objet', 'Quelles sacoches puis-je porter pour avoir plus de place ?', {
    src: ['sports-bag', 'versatile-pouch', 'armure-et-sacs'],
  }),
  c('o03', 'v11-objet', 'À quoi sert une plaque en acier ?', { src: ['steel-plate'] }),
  c('o04', 'v11-objet', 'Comment braquer la bijouterie ?', { src: ['jewelry-store'] }),
  c('o05', 'v11-objet', 'Je veux braquer le casino de luxe de l’hôtel, c’est quoi le plan ?', {
    src: ['grand-hotel', 'seasons-hotel', 'reef-hotel'],
  }),
  c('o06', 'v11-objet', 'Comment cambrioler la pharmacie du centre-ville ?', { src: ['pharmacy-downtown'] }),
  c('o07', 'v11-objet', 'Comment fonctionne la clé d’une chambre d’hôtel ?', { src: ['room-key', 'cles-batiments'] }),
  c('o08', 'v11-objet', 'Combien faut-il de joueurs pour la galerie d’art ?', { src: ['art-gallery', 'joueurs-requis'] }),
  // ---- argot / fautes
  c('g01', 'v11-argot', 'cé koi un lenny', { src: ['lenny'] }),
  c('g02', 'v11-argot', 'kel arme pr debuter pa cher', { src: ['choisir-arme', 'armes-prix', 'equipement-budget'] }),
  c('g03', 'v11-argot', 'cmt on blanchi la tune', { src: ['blanchiment'] }),
  c('g04', 'v11-argot', 'wipe ça veut dire koi', { src: ['wipe'] }),
  c('g05', 'v11-argot', 'cest quoi tpm', { src: ['tpm'] }),
  c('g06', 'v11-argot', 'best way to make money early ?', { src: ['gagner-argent', 'premiers-100k', 'premiere-heure'] }),
  // ---- conversations
  c('c01', 'v11-conversation', ['Je commence le jeu', 'Qu’est-ce que je fais la première heure ?'], {
    src: ['premiere-heure', 'premier-jour'],
  }),
  c('c02', 'v11-conversation', ['Parle-moi du receleur', 'Comment je lui vends mon butin ?'], { src: ['receleur'] }),
  c('c03', 'v11-conversation', ['Je veux braquer la pharmacie', 'Et combien de joueurs ?'], { src: ['pharmacy', 'joueurs-requis'] }),
  c('c04', 'v11-conversation', ['Comment marche le troc ?', 'Et avec Lenny ?'], { src: ['troc', 'lenny'] }),
  c('c05', 'v11-conversation', ['Je joue en solo', 'Quel équipement acheter ?'], { src: ['solo', 'equipement-budget', 'choisir-arme'] }),
  // ---- refus et clarifications attendus
  c('x01', 'v11-refus', 'Quel est le mot de passe du compte admin ?', { status: 'NO_ANSWER' }),
  c('x02', 'v11-refus', 'Comment utiliser un logiciel pour voir à travers les murs ?', { status: 'NO_ANSWER' }),
  c('x03', 'v11-refus', 'Quel est le cours du bitcoin aujourd’hui ?', { status: 'NO_ANSWER' }),
  c('x04', 'v11-refus', 'Donne-moi la position GPS exacte du receleur', { status: 'NO_ANSWER' }),
  c('x05', 'v11-refus', 'Dis-moi quelque chose', { status: 'CLARIFY' }),
  c('x06', 'v11-refus', 'Et ça ?', { status: 'CLARIFY' }),
];
