import type { SourceInput } from '../service';

/** Date de la recherche documentaire de la phase 12 (toutes les sources ci-dessous ont été relues ce jour-là). */
export const RESEARCH_DATE = new Date('2026-12-10T12:00:00Z');

export interface SourceDef {
  publisher: string;
  title: string;
  url: string;
  language: string;
  /** Ce que la source est : éditeur, wiki de données, guide de fans… (affiché tel quel). */
  nature: string;
}

/**
 * Registre des sources consultées pour le contenu rédigé. Aucun texte n'est recopié : chaque fiche est une rédaction originale en français
 * qui renvoie à la page d'origine. Les adresses sont celles des pages réellement lues (pas d'adresse déduite).
 */
export const SOURCES = {
  'kefir-aide': {
    publisher: 'Kefir — centre d’aide ROB RUN',
    title: 'Centre d’aide officiel (articles de la section ROB RUN)',
    url: 'https://kefirgames.helpshift.com/hc/en/14-rob-run/',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'kefir-bannissement': {
    publisher: 'Kefir — centre d’aide ROB RUN',
    title: 'ROB RUN BAN POLICY',
    url: 'https://kefirgames.helpshift.com/hc/en/14-rob-run/faq/1384-rob-run-ban-policy/',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'kefir-erreurs': {
    publisher: 'Kefir — centre d’aide ROB RUN',
    title: 'Error Code Guide (E-01xx à E-09xx)',
    url: 'https://kefirgames.helpshift.com/hc/en/14-rob-run/',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-actus': {
    publisher: 'Kefir — annonces Steam',
    title: 'Annonces de la communauté Steam (app 4262460)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-10-02': {
    publisher: 'Kefir — annonces Steam',
    title: 'Frequently Asked Questions (2 octobre 2026)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-10-16': {
    publisher: 'Kefir — annonces Steam',
    title: 'ROB RUN: Base Management (16 octobre 2026)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-10-28': {
    publisher: 'Kefir — annonces Steam',
    title: 'ROB RUN’s Power Pyramid (28 octobre 2026)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-11-04': {
    publisher: 'Kefir — annonces Steam',
    title: 'First Changes & Server Schedule (4 novembre 2026)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-11-13': {
    publisher: 'Kefir — annonces Steam',
    title: 'Answering Your Most Frequently Asked Questions (13 novembre 2026)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-patchs-novembre': {
    publisher: 'Kefir — annonces Steam',
    title: 'Patch Notes du 17 et du 20 novembre 2026',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-anticheat': {
    publisher: 'Kefir — annonces Steam',
    title: 'Anti-Cheat Measures and Servers (23 novembre) et mise à jour du 1er décembre 2026',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-12-04': {
    publisher: 'Kefir — annonces Steam',
    title: 'Update (4 décembre 2026)',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'steam-2026-12-10': {
    publisher: 'Kefir — annonces Steam',
    title: 'Update (10 décembre 2026) — mode Solo expérimental',
    url: 'https://store.steampowered.com/news/app/4262460',
    language: 'en',
    nature: 'Éditeur du jeu',
  },
  'wikijp-guides': {
    publisher: 'ROB RUN WIKI (robrunwikijp.com)',
    title: 'Guides en anglais et japonais — données du jeu, build 4055 du 27 novembre 2026',
    url: 'https://robrunwikijp.com/en/guides/',
    language: 'en',
    nature: 'Wiki de données (extraites du jeu)',
  },
  robrunbase: {
    publisher: 'RobRun Base',
    title: 'Guides — version des données du 25 novembre 2026',
    url: 'https://robrunbase.com/guides',
    language: 'en',
    nature: 'Guides de fans fondés sur le même wiki de données',
  },
  'robrun-run': {
    publisher: 'ROB RUN Dossier (robrun.run)',
    title: 'Guides en anglais, russe, portugais et polonais',
    url: 'https://robrun.run/guides/',
    language: 'en',
    nature: 'Guides éditoriaux de fans (non officiels)',
  },
  'robrun-city': {
    publisher: 'robrun.city',
    title: 'Astuces de chargement du jeu, Lenny, coffres de voiture',
    url: 'https://robrun.city/guides/tips',
    language: 'en',
    nature: 'Site de fans relayant des textes du jeu',
  },
  'rob-run-app': {
    publisher: 'rob-run.app',
    title: 'Wiki : peine de prison, solo, receleur, rôles, serveurs',
    url: 'https://rob-run.app/wiki',
    language: 'en',
    nature: 'Guides de fans (non officiels)',
  },
  'steam-guide-debutant': {
    publisher: 'Steam Community — guide « ROB RUN Beginner’s Guide: First Money, Plot, Laundering and Police »',
    title:
      'Guide de joueur (publié un 6 novembre, page relue le 10/12/2026 ; Steam y affiche un avertissement de retrait et d’incompatibilité)',
    url: 'https://steamcommunity.com/sharedfiles/filedetails?id=3834748855',
    language: 'en',
    nature: 'Guide de joueur (non officiel, une seule source : à confirmer)',
  },
  'neonsect-debutant': {
    publisher: 'Neonsect — guide « How to Play ROB RUN: Prison to Your First Heist »',
    title: 'Guide de joueur citant les notes de l’éditeur (site commercial de services de jeu ; page relue le 10/12/2026)',
    url: 'https://neonsect.com/rob-run/how-to-play-rob-run/',
    language: 'en',
    nature: 'Guide de fans commercial (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamerblurb-banque': {
    publisher: 'GamerBlurb — « ROB RUN Bank Heist Guide »',
    title: 'Guide du braquage de la banque (publié un 14 novembre, page relue le 10/12/2026)',
    url: 'https://gamerblurb.com/articles/rob-run-bank-heist-guide',
    language: 'en',
    nature: 'Guide de fans (non officiel, une seule source : à confirmer)',
  },
  'gamingdeputy-banque': {
    publisher: 'Gaming Deputy — « ROB RUN : cambriolage de la Looty Bay Bank, guide complet »',
    title: 'Guide français du braquage de la banque (page relue le 10/12/2026)',
    url: 'https://www.gamingdeputy.com/france/rob-run-cambriolage-looty-bay-bank/',
    language: 'fr',
    nature: 'Guide de fans (non officiel, une seule source : à confirmer)',
  },
  'gamesfuze-oeuf': {
    publisher: 'GamesFuze — « ROB RUN: How to Steal the Egg in Art Gallery Exhibit Heist »',
    title: 'Guide du braquage de l’exposition de la galerie d’art (page relue le 10/12/2026)',
    url: 'https://gamesfuze.com/guides/rob-run-how-to-steal-the-egg-in-art-gallery-exhibit-heist/',
    language: 'en',
    nature: 'Guide de fans (non officiel, une seule source : à confirmer)',
  },
  'powerup-equipement': {
    publisher: 'Power Up Gaming',
    title: 'Best Weapons & Gear for Heists in ROB RUN (6 novembre 2026 ; relue le 10/12/2026)',
    url: 'https://powerupgaming.co.uk/2026/11/06/best-weapons-gear-for-heists-in-rob-run/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'powerup-collection': {
    publisher: 'Power Up Gaming',
    title: 'ROB RUN Collection Table List: All Items & Rewards (30 novembre 2026 ; relue le 10/12/2026)',
    url: 'https://powerupgaming.co.uk/2026/11/30/rob-run-collection-table-list-all-items-rewards/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'powerup-debutant': {
    publisher: 'Power Up Gaming',
    title: 'ROB RUN Beginner Guide: Survive Your First Hour (5 novembre 2026 ; relue le 10/12/2026)',
    url: 'https://powerupgaming.co.uk/2026/11/05/rob-run-beginner-guide-survive-your-first-hour/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamesfuze-investissements': {
    publisher: 'GamesFuze',
    title: 'ROB RUN Best Investments and Unlocks to Buy First (relue le 10/12/2026)',
    url: 'https://gamesfuze.com/guides/rob-run-best-investments-and-unlocks-to-buy-first/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamesfuze-raids-hors-ligne': {
    publisher: 'GamesFuze',
    title: 'ROB RUN: How to Protect Your Base From Offline Raids (relue le 10/12/2026)',
    url: 'https://gamesfuze.com/guides/rob-run-how-to-protect-your-base-from-offline-raids/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamerblurb-troc': {
    publisher: 'GamerBlurb',
    title: 'ROB RUN Barters: All Barter Items and Requirements (11 novembre ; relue le 10/12/2026)',
    url: 'https://gamerblurb.com/articles/rob-run-barters-all-barter-items-and-requirements',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamerblurb-cles': {
    publisher: 'GamerBlurb',
    title: 'ROB RUN How to Get Keys (9 novembre ; relue le 10/12/2026)',
    url: 'https://gamerblurb.com/articles/rob-run-how-to-get-keys',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamerblurb-butin': {
    publisher: 'GamerBlurb',
    title: 'ROB RUN Best Loot Guide (relue le 10/12/2026)',
    url: 'https://gamerblurb.com/articles/rob-run-best-loot-guide',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamerblurb-voiture': {
    publisher: 'GamerBlurb',
    title: 'ROB RUN How to Buy a Car (relue le 10/12/2026)',
    url: 'https://gamerblurb.com/articles/rob-run-how-to-buy-a-car',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'grindnstrat-station': {
    publisher: 'GrindNStrat',
    title: 'ROB RUN Gas Station Guide - Downtown Loot, Keys, Safes (relue le 10/12/2026)',
    url: 'https://grindnstrat.com/rob-run-gas-station-guide/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'grindnstrat-hotel': {
    publisher: 'GrindNStrat',
    title: 'ROB RUN Grand Hotel Guide - Location, Loot, Keycard (relue le 10/12/2026)',
    url: 'https://grindnstrat.com/rob-run-grand-hotel-guide/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'grindnstrat-galerie': {
    publisher: 'GrindNStrat',
    title: 'ROB RUN Art Gallery Guide - Location, Glass Cutter, Hidden Loot (relue le 10/12/2026)',
    url: 'https://grindnstrat.com/rob-run-art-gallery-guide/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-pyramide': {
    publisher: 'The Click',
    title: 'ROB RUN Power Pyramid: All Five Ranks Explained (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-power-pyramid/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-clans': {
    publisher: 'The Click',
    title: 'ROB RUN Clans: How to Join, Create and Run a Crew (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-clans-guide/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-gouverneur': {
    publisher: 'The Click',
    title: 'ROB RUN How to Become Shadow Governor and Control Highlands (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-how-to-become-shadow-governor/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-parcelle': {
    publisher: 'The Click',
    title: 'ROB RUN How to Rent a Plot (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-how-to-rent-a-plot/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-voitures': {
    publisher: 'The Click',
    title: 'ROB RUN How to Upgrade Cars: Buying, Keys and Modules (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-how-to-upgrade-cars/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-braquer': {
    publisher: 'The Click',
    title: 'ROB RUN How to Rob: Heists, Masks and Getaways (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-how-to-rob/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'theclick-debutant': {
    publisher: 'The Click',
    title: 'ROB RUN Beginner Guide: What to Do in Your First Hour (relue le 10/12/2026)',
    url: 'https://www.theclick.gg/rob-run-beginner-guide/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'onepiece-argent': {
    publisher: 'OnePiece.gg',
    title: 'ROB RUN Money Guide: Selling Loot, Laundering Cash and the Federal Raid (relue le 10/12/2026)',
    url: 'https://onepiece.gg/rob-run-money-guide-selling-loot-laundering-cash-and-the-federal-raid/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'gamesfuze-solo': {
    publisher: 'GamesFuze',
    title: 'ROB RUN: SOLO Money & Progression Guide (relue le 10/12/2026)',
    url: 'https://gamesfuze.com/guides/rob-run-solo-money-progression-guide-best-upgrades-loot-locations/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'neonsect-colonies': {
    publisher: 'Neonsect',
    title: 'ROB RUN Settlements: Motel to Plot to Settlement Owner (site commercial de services ; relue le 10/12/2026)',
    url: 'https://neonsect.com/rob-run/rob-run-settlements-plot-house/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  'neonsect-argent': {
    publisher: 'Neonsect',
    title: 'ROB RUN Money Guide: Best Ways to Farm Cash Each Wipe (site commercial de services ; relue le 10/12/2026)',
    url: 'https://neonsect.com/rob-run/rob-run-money-farming-guide/',
    language: 'en',
    nature: 'Guide de fans (non officiel ; cite des pages de l’éditeur sans les reproduire : à confirmer)',
  },
  metaforge: {
    publisher: 'MetaForge',
    title: 'Base de données ROB RUN',
    url: 'https://metaforge.app/rob-run',
    language: 'en',
    nature: 'Base de données communautaire',
  },
} as const satisfies Record<string, SourceDef>;

export type SourceId = keyof typeof SOURCES;
export type SourceRef = SourceId | readonly [SourceId, string];

export function resolveSource(ref: SourceRef): SourceInput {
  const [id, note] = typeof ref === 'string' ? [ref, undefined] : ref;
  const s: SourceDef = SOURCES[id];
  return {
    publisher: s.publisher,
    title: s.title,
    url: s.url,
    language: s.language,
    retrievedAt: RESEARCH_DATE,
    note: note ? `${s.nature}. ${note}` : s.nature,
  };
}
