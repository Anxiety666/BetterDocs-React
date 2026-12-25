/**
 * Génère le GUIDE DE TEST INTERACTIF (`docs/recette/guide-interactif.html`) : une page unique, sans serveur ni dépendance, avec cases à
 * cocher mémorisées dans le navigateur, filtres, progression, notes par test et liens directs vers le site de démonstration.
 *
 * Sources : table des routes (`ROUTES`), catalogue des 26 automatisations (`AUTOMATIONS`) et parcours rédigés ci-dessous.
 * Aucune donnée réelle, aucun appel réseau. Relancer après toute modification : `npm run recette:guide`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { AUTOMATIONS } from '@robrun/core';
import { ROUTES, type RouteDef } from '../apps/web/src/lib/routes';

const SITE = 'http://localhost:3000';
const OUT = path.resolve(__dirname, '../docs/recette/guide-interactif.html');

/** Identités du faux Discord (mode démonstration) : clé de connexion → ce qu'elle permet de tester. */
const IDENTITIES: { key: string; name: string; role: string; use: string }[] = [
  {
    key: 'proprio',
    name: 'Le Patron',
    role: 'Administrateur principal',
    use: 'Tout voir et tout configurer (équivaut au propriétaire du site).',
  },
  {
    key: 'admin',
    name: 'Vipère',
    role: 'Chef de bande',
    use: 'Administrateur du serveur avec permissions de rôle (pas administrateur principal).',
  },
  { key: 'fondateur', name: 'Aigle', role: 'Fondateur', use: 'Rôle le plus haut : toutes les permissions du catalogue.' },
  { key: 'officier', name: 'Aquila', role: 'Officier', use: 'Gestion du clan : finances, membres, opérations.' },
  { key: 'capitaine', name: 'Corbeau', role: 'Capitaine', use: 'Contributions et classement ; premier capitaine.' },
  { key: 'capitaine2', name: 'Milan', role: 'Capitaine', use: 'Second capitaine (vérifier qu’il ne voit pas les saisies de l’autre).' },
  { key: 'lieutenant', name: 'Faucon', role: 'Lieutenant', use: 'Intermédiaire : opérations et membres.' },
  { key: 'membre', name: 'Ombre', role: 'Équipier', use: 'Membre ordinaire : le point de vue du plus grand nombre.' },
  { key: 'recrue', name: 'Pousse', role: 'Recrue', use: 'Lecture seule des finances, jamais la banque.' },
  { key: 'recruecapitaine', name: 'Hybride', role: 'Recrue + Capitaine', use: 'Cumul de rôles : les droits s’additionnent.' },
  {
    key: 'auditeur',
    name: '(Comptable)',
    role: 'Comptable',
    use: 'Lecture des finances sans autre privilège (si présent à la connexion).',
  },
  { key: 'sansrole', name: 'Curieux', role: 'Sans rôle', use: 'Membre du serveur sans rôle : doit être refusé presque partout.' },
  { key: 'exterieur', name: 'Passant', role: 'Hors serveur', use: 'Absent du serveur : la connexion doit être refusée.' },
];

interface Test {
  id: string;
  section: string;
  title: string;
  as: string;
  url?: string;
  steps: string[];
  expect: string;
}

const T: Test[] = [];
const add = (t: Test) => T.push(t);

// ---------------------------------------------------------------- Parcours rédigés
add({
  id: 'acces-01',
  section: 'Accès et connexion',
  title: 'Connexion d’un membre',
  as: 'membre',
  url: '/connexion',
  steps: ['Cliquer « Se connecter avec Discord »', 'Choisir « Ombre » sur la page du faux Discord'],
  expect: 'Arrivée sur le tableau de bord ; nom et rôle visibles dans le menu ; aucune page d’administration dans le menu.',
});
add({
  id: 'acces-02',
  section: 'Accès et connexion',
  title: 'Refus d’un compte hors serveur',
  as: 'exterieur',
  url: '/connexion',
  steps: ['Se connecter en tant que « Passant »'],
  expect: 'Message d’accès refusé clair, aucune session ouverte.',
});
add({
  id: 'acces-03',
  section: 'Accès et connexion',
  title: 'Compte sans rôle',
  as: 'sansrole',
  url: '/connexion',
  steps: ['Se connecter en tant que « Curieux »', 'Essayer d’ouvrir /finances et /admin dans la barre d’adresse'],
  expect: 'Accès refusé (page « Accès refusé »), jamais un contenu partiel.',
});
add({
  id: 'acces-04',
  section: 'Accès et connexion',
  title: 'Déconnexion',
  as: 'membre',
  url: '/tableau-de-bord',
  steps: ['Cliquer « Se déconnecter »', 'Revenir en arrière dans le navigateur'],
  expect: 'Retour à la page de connexion ; le retour arrière ne ré-affiche aucune donnée privée.',
});
add({
  id: 'acces-05',
  section: 'Accès et connexion',
  title: 'Pages légales publiques',
  as: '(non connecté)',
  url: '/conditions-utilisation',
  steps: ['Ouvrir /conditions-utilisation puis /confidentialite sans être connecté'],
  expect: 'Les deux pages s’affichent ; aucune autre page privée n’est accessible sans connexion.',
});

add({
  id: 'accueil-01',
  section: 'Accueil et navigation',
  title: 'Quartier général',
  as: 'membre',
  url: '/tableau-de-bord',
  steps: ['Observer l’accueil', 'Parcourir « Les univers »'],
  expect: 'Données fictives cohérentes, aucun encart vide ni message d’erreur ; les univers mènent à de vraies pages.',
});
add({
  id: 'accueil-02',
  section: 'Accueil et navigation',
  title: 'Recherche rapide (Ctrl+K)',
  as: 'membre',
  url: '/tableau-de-bord',
  steps: ['Appuyer sur Ctrl+K', 'Taper « arme » puis « opération »'],
  expect: 'Seules des pages et fiches autorisées sont proposées ; Entrée ouvre le résultat.',
});
add({
  id: 'accueil-03',
  section: 'Accueil et navigation',
  title: 'Téléphone',
  as: 'membre',
  url: '/tableau-de-bord',
  steps: ['Réduire la fenêtre à 390 px de large (ou F12 → mode appareil)', 'Utiliser la barre du bas et la feuille « Menu »'],
  expect: 'Aucun défilement horizontal ; boutons faciles à toucher ; le menu se ferme avec Échap.',
});

add({
  id: 'wiki-01',
  section: 'Encyclopédie et STRATEGY',
  title: 'Parcourir l’encyclopédie',
  as: 'membre',
  url: '/encyclopedie',
  steps: ['Ouvrir une catégorie (armes)', 'Changer de vue (grille, liste)', 'Ouvrir une fiche puis revenir'],
  expect:
    'Les fiches s’ouvrent ; le retour conserve les filtres ; les illustrations sont génériques (jamais présentées comme des images du jeu).',
});
add({
  id: 'wiki-02',
  section: 'Encyclopédie et STRATEGY',
  title: 'Bibliothèque graphique',
  as: '(hors site)',
  steps: [
    'Ouvrir docs/bibliotheque-graphique-13-7/index.html (recette.cmd, option « Bibliothèque graphique »)',
    'Chercher une ressource, filtrer par famille',
  ],
  expect: 'Les 425 ressources se parcourent sans serveur ; chaque image affiche sa provenance ; les manquantes sont signalées.',
});
add({
  id: 'wiki-03',
  section: 'Encyclopédie et STRATEGY',
  title: 'Comparer deux armes',
  as: 'membre',
  url: '/strategie?onglet=armes',
  steps: ['Choisir deux armes', 'Copier le lien de comparaison et l’ouvrir dans un autre onglet'],
  expect: 'Le lien rouvre la même comparaison ; données absentes affichées « n.d. », jamais inventées.',
});
add({
  id: 'wiki-04',
  section: 'Encyclopédie et STRATEGY',
  title: 'ZOBIUM INTELLIGENCE',
  as: 'membre',
  url: '/zobium-intelligence',
  steps: ['Poser « Comment gagner de l’argent au début ? »', 'Poser une question hors sujet'],
  expect: 'Réponse sourcée, ou « pas de réponse fiable » ; jamais présenté comme un modèle de langage ; aucun appel externe.',
});
add({
  id: 'wiki-05',
  section: 'Encyclopédie et STRATEGY',
  title: 'Académie',
  as: 'membre',
  url: '/academie',
  steps: ['Ouvrir un parcours', 'Passer un quiz'],
  expect: 'Réponses corrigées avec explication seulement après validation ; aucun rôle Discord attribué.',
});

add({
  id: 'fin-01',
  section: 'Finances',
  title: 'Saisir un don (capitaine)',
  as: 'capitaine',
  url: '/finances',
  steps: ['Saisir une contribution fictive', 'Recharger la page'],
  expect: 'Montant exact, historique ajouté, rien d’éditable après coup (correction = nouvelle écriture motivée).',
});
add({
  id: 'fin-02',
  section: 'Finances',
  title: 'Cloisonnement des finances',
  as: 'capitaine2',
  url: '/finances',
  steps: ['Se connecter avec le second capitaine', 'Chercher les saisies du premier'],
  expect: 'Selon les droits : jamais d’accès aux données qu’il n’a pas le droit de voir.',
});
add({
  id: 'fin-03',
  section: 'Finances',
  title: 'Recrue : lecture seule',
  as: 'recrue',
  url: '/finances',
  steps: ['Ouvrir /finances puis /banque'],
  expect: 'Lecture seule des finances ; /banque refusée ; aucun bouton d’écriture.',
});
add({
  id: 'fin-04',
  section: 'Finances',
  title: 'Banque et solde dérivé',
  as: 'officier',
  url: '/banque',
  steps: ['Observer le solde', 'Lire la mention « calcul, pas le solde réel du jeu »'],
  expect: 'Le solde est un calcul ; la mention est visible ; aucune écriture sans motif.',
});
add({
  id: 'fin-05',
  section: 'Finances',
  title: 'Corrections avec aperçu',
  as: 'officier',
  url: '/corrections',
  steps: [
    'Préparer une correction avec un motif',
    'Lire l’aperçu avant de confirmer (ne pas confirmer si vous voulez garder la démo intacte)',
  ],
  expect: 'Aperçu sans écriture ; motif obligatoire ; confirmation distincte.',
});

add({
  id: 'ops-01',
  section: 'Opérations et COMMAND CENTER',
  title: 'Calendrier et opération du soir',
  as: 'membre',
  url: '/commandement',
  steps: ['Ouvrir l’opération « ce soir »', 'Répondre « Présent » puis « Absent »'],
  expect: 'La réponse est enregistrée ; la composition se met à jour ; le compte à rebours est cohérent.',
});
add({
  id: 'ops-02',
  section: 'Opérations et COMMAND CENTER',
  title: 'Créer une opération guidée',
  as: 'lieutenant',
  url: '/commandement/nouvelle',
  steps: ['Suivre les étapes', 'Laisser « Publier sur Discord » décoché'],
  expect: 'Brouillon enregistrable ; rien n’est publié ; opération invisible aux autres tant que brouillon (404 pour eux).',
});
add({
  id: 'ops-03',
  section: 'Opérations et COMMAND CENTER',
  title: 'Départ collectif',
  as: 'proprio',
  url: '/admin/depart-collectif',
  steps: ['Observer le départ planifié', 'Ne PAS annoncer (rien ne doit partir)'],
  expect: 'Planification seulement : aucun Wipe financier, aucune modification de rôle.',
});
add({
  id: 'ops-04',
  section: 'Opérations et COMMAND CENTER',
  title: 'Mode En partie',
  as: 'membre',
  url: '/en-partie',
  steps: ['Lancer un minuteur de 1 minute', 'Recharger la page'],
  expect: 'Le minuteur survit au rechargement (stocké dans le navigateur seulement).',
});

add({
  id: 'prog-01',
  section: 'PROGRESSION et identité',
  title: 'Progression d’un membre',
  as: 'membre',
  url: '/progression',
  steps: ['Parcourir les onglets', 'Ouvrir un trophée'],
  expect: 'Niveau, titres, défis cohérents ; un trophée secret ne révèle ni nom ni condition.',
});
add({
  id: 'prog-02',
  section: 'PROGRESSION et identité',
  title: 'Atelier d’identité',
  as: 'membre',
  url: '/profil/atelier',
  steps: ['Équiper un cadre débloqué', 'Essayer d’équiper un élément verrouillé'],
  expect: 'Le débloqué s’équipe ; le verrouillé est refusé ; aucune permission n’est liée.',
});
add({
  id: 'prog-03',
  section: 'PROGRESSION et identité',
  title: 'Fiche de joueur publique',
  as: 'membre',
  url: '/membres',
  steps: ['Ouvrir la fiche d’un autre membre'],
  expect: 'Aucune donnée financière ; devise et niveau selon les règles de visibilité.',
});

add({
  id: 'adm-01',
  section: 'Administration',
  title: 'Permissions par rôle',
  as: 'proprio',
  url: '/admin/permissions',
  steps: ['Ouvrir un rôle', 'Observer l’aperçu des droits ajoutés'],
  expect: 'On ne peut accorder que ce qu’on détient ; un rôle égal ou supérieur est non modifiable.',
});
add({
  id: 'adm-02',
  section: 'Administration',
  title: 'Santé du système',
  as: 'proprio',
  url: '/admin/sante',
  steps: ['Lire chaque indicateur'],
  expect: 'Chaque problème = explication + solution ; aucun secret affiché.',
});
add({
  id: 'adm-03',
  section: 'Administration',
  title: 'Marque provisoire',
  as: 'proprio',
  url: '/admin/configuration',
  steps: ['Repérer la section « Marque »'],
  expect: 'Noms provisoires : ne rien changer pendant la recette.',
});
add({
  id: 'adm-04',
  section: 'Administration',
  title: 'Sauvegardes (lecture)',
  as: 'proprio',
  url: '/admin/sante',
  steps: ['Lire l’état des sauvegardes'],
  expect: 'Historique lisible ; jamais de restauration vers la production.',
});

add({
  id: 'auto-00',
  section: 'Automatisations',
  title: 'Studio SMART AUTOMATION',
  as: 'proprio',
  url: '/admin/automatisation/studio',
  steps: ['Ouvrir une automatisation', 'Construire un message dans l’atelier', 'Lire l’aperçu Discord'],
  expect: 'Aperçu fictif, rien d’envoyé ; arrêt automatique après 5 échecs documenté ; l’atelier est inactif en mode anonymisé.',
});
add({
  id: 'auto-01',
  section: 'Automatisations',
  title: 'Import / duplication atomiques',
  as: 'proprio',
  url: '/admin/automatisation/studio',
  steps: ['Exporter une configuration', 'Importer un fichier volontairement invalide'],
  expect: 'Échec propre : aucune modification partielle (ni réglage ni audit).',
});

add({
  id: 'bot-01',
  section: 'Bot El Zobbot (serveur Discord de TEST)',
  title: 'Signal de vie',
  as: 'proprio',
  url: '/admin/bot',
  steps: ['Démarrer en mode « test » (option 4)', 'Ouvrir /admin/bot'],
  expect: 'Le bot apparaît « en ligne » avec sa version ; en démonstration il est volontairement absent.',
});
add({
  id: 'bot-02',
  section: 'Bot El Zobbot (serveur Discord de TEST)',
  title: 'Commandes /aide et /profil',
  as: '(Discord de test)',
  steps: ['Dans le serveur de TEST, taper /aide puis /profil'],
  expect: 'Réponses privées (éphémères) ; /aide limitée aux commandes autorisées par vos rôles.',
});
add({
  id: 'bot-03',
  section: 'Bot El Zobbot (serveur Discord de TEST)',
  title: 'Écriture avec confirmation',
  as: '(Discord de test)',
  steps: ['Lancer une commande d’écriture avec un montant fictif', 'Lire l’aperçu avant de confirmer'],
  expect: 'Aperçu → bouton de confirmation → résultat ; double clic = une seule écriture.',
});
add({
  id: 'bot-04',
  section: 'Bot El Zobbot (serveur Discord de TEST)',
  title: 'Retrait de rôle en cours de session',
  as: '(Discord de test)',
  steps: ['Retirer un rôle à votre compte de test dans Discord', 'Recharger une page autorisée par ce rôle sur le site'],
  expect: 'En moins d’une minute (10 s pour les droits sensibles) l’accès est retiré.',
});

// ---------------------------------------------------------------- Une fiche par page de la table de routes
const routes = ROUTES as readonly RouteDef[];
for (const r of routes) {
  if (r.href.includes('[')) continue;
  const needs = [...r.requires, ...(r.anyOf ? [`l’une de : ${r.anyOf.join(', ')}`] : [])];
  add({
    id: `page${r.href.replace(/[^a-z0-9]+/gi, '-')}`,
    section: 'Chaque page du site',
    title: `${r.label} (${r.href})`,
    as: needs.length === 0 ? 'tout membre' : 'un rôle autorisé',
    url: r.href,
    steps: [
      `Ouvrir la page avec un rôle qui détient : ${needs.length ? needs.join(', ') : 'aucune permission particulière'}`,
      'Parcourir la page, tester un bouton ou un filtre',
      'Avec un rôle SANS ce droit : la page doit être refusée',
    ],
    expect: `${r.description}. Pas de texte coupé, pas d’erreur, version téléphone lisible.`,
  });
}

// ---------------------------------------------------------------- Une fiche par automatisation
for (const a of AUTOMATIONS) {
  add({
    id: `auto-${a.key}`,
    section: 'Les 26 automatisations',
    title: `${a.label} (${a.key})`,
    as: 'proprio',
    url: '/admin/automatisation',
    steps: [
      'Ouvrir la carte, lire « À quoi ça sert »',
      'Régler le salon (faux Discord) puis cliquer « Tester » : valeurs fictives, rien d’envoyé en vrai',
      a.audience.public
        ? 'Données publiques du jeu : tout salon convient'
        : `Salon réservé aux rôles ayant : ${a.audience.perms.join(', ') || 'rôles choisis'} (sinon avertissement)`,
      'Test RÉEL (serveur de test seulement) : « Exécuter maintenant » demande une confirmation avant tout envoi',
    ],
    expect: `${a.description}. Désactivée par défaut ; aucun envoi sans activation explicite.`,
  });
}

// ---------------------------------------------------------------- Rendu
const sections = [...new Set(T.map((t) => t.section))];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const idBy = (key: string) => IDENTITIES.find((i) => i.key === key);

const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Guide de recette EL ZOBIUM</title>
<style>
:root{color-scheme:dark;--bg:#14151a;--card:#1d1f27;--line:#2c2f3a;--tx:#e9eaf0;--mut:#a3a7b5;--ac:#e0b45a;--ok:#4cc38a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 system-ui,Segoe UI,sans-serif}
header{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line);padding:12px 20px}
h1{font-size:20px;margin:0 0 6px}main{max-width:980px;margin:0 auto;padding:16px 20px 80px}
h2{font-size:18px;margin:32px 0 10px;border-bottom:1px solid var(--line);padding-bottom:6px}
.bar{height:8px;background:var(--line);border-radius:4px;overflow:hidden}.bar i{display:block;height:100%;background:var(--ok);width:0}
.tools{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}input[type=search],select,button,textarea{background:var(--card);color:var(--tx);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit}
button{cursor:pointer;min-height:44px}a{color:var(--ac)}
.t{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:10px 0}.t.done{border-color:var(--ok)}
.t label{display:flex;gap:10px;align-items:flex-start;font-weight:600;cursor:pointer}.t input[type=checkbox]{width:22px;height:22px;margin-top:2px;flex:none}
.meta{color:var(--mut);font-size:14px;margin:4px 0 0 32px}.t ol{margin:8px 0 8px 52px;padding:0}.exp{margin:6px 0 0 32px;color:var(--mut)}.exp b{color:var(--tx)}
textarea{width:calc(100% - 32px);margin:8px 0 0 32px;min-height:38px}
.st{display:inline-flex;gap:4px;margin:6px 0 0 32px}.st button{min-height:36px;padding:2px 10px}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left}
@media(max-width:600px){.t ol{margin-left:30px}textarea,.meta,.exp,.st{margin-left:0;width:100%}}
</style></head><body>
<header><h1>Guide de recette EL ZOBIUM</h1>
<div class="bar"><i id="bar"></i></div><div id="count" class="meta" style="margin:4px 0 0"></div>
<div class="tools"><input type="search" id="q" placeholder="Filtrer (page, rôle, mot-clé)" aria-label="Filtrer"><select id="f" aria-label="Afficher"><option value="all">Tous</option><option value="todo">À faire</option><option value="ko">Échecs</option><option value="done">Faits</option></select>
<button id="exp">Exporter mes résultats</button><button id="rst">Tout réinitialiser</button></div></header>
<main>
<p>Site de démonstration : <a href="${SITE}/connexion">${SITE}</a> (lancez d’abord <code>recette.cmd</code>, option 1). Vos coches et notes sont enregistrées <b>dans ce navigateur seulement</b>.
Rien ici n’envoie quoi que ce soit à Discord : le mode démonstration utilise un faux Discord.</p>
<h2>Identités de test</h2>
<p>Sur la page de connexion, choisissez l’identité indiquée à côté de chaque test.</p>
<table><tr><th>Clé</th><th>Nom</th><th>Rôle</th><th>Sert à</th></tr>
${IDENTITIES.map((i) => `<tr><td><code>${i.key}</code></td><td>${esc(i.name)}</td><td>${esc(i.role)}</td><td>${esc(i.use)}</td></tr>`).join('\n')}</table>
${sections
  .map(
    (s) => `<section data-sec><h2>${esc(s)}</h2>
${T.filter((t) => t.section === s)
  .map((t) => {
    const who = idBy(t.as);
    const link = t.url ? ` · <a href="${SITE}${esc(t.url)}" target="_blank" rel="noopener">ouvrir ${esc(t.url)}</a>` : '';
    return `<div class="t" data-id="${esc(t.id)}"><label><input type="checkbox"><span>${esc(t.title)}</span></label>
<div class="meta">Identité : ${who ? `<b>${esc(who.name)}</b> (<code>${who.key}</code>, ${esc(who.role)})` : esc(t.as)}${link}</div>
<ol>${t.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
<div class="exp"><b>Résultat attendu :</b> ${esc(t.expect)}</div>
<div class="st"><button type="button" data-ko>Échec</button></div>
<textarea placeholder="Notes (ce que vous avez vu)" aria-label="Notes"></textarea></div>`;
  })
  .join('\n')}</section>`,
  )
  .join('\n')}
</main>
<script>
const K='elzobium.recette.v1';let S={};try{S=JSON.parse(localStorage.getItem(K)||'{}')}catch{}
const save=()=>localStorage.setItem(K,JSON.stringify(S));
const cards=[...document.querySelectorAll('.t')];
function paint(){let d=0,k=0;for(const c of cards){const s=S[c.dataset.id]||{};c.querySelector('input').checked=!!s.done;c.classList.toggle('done',!!s.done);c.querySelector('textarea').value=s.note||'';c.querySelector('[data-ko]').textContent=s.ko?'Échec noté (annuler)':'Échec';if(s.done)d++;if(s.ko)k++}
document.getElementById('bar').style.width=(100*d/cards.length)+'%';document.getElementById('count').textContent=d+' / '+cards.length+' faits · '+k+' échec(s) noté(s)';filter()}
function filter(){const q=document.getElementById('q').value.toLowerCase(),f=document.getElementById('f').value;for(const c of cards){const s=S[c.dataset.id]||{};let v=c.textContent.toLowerCase().includes(q);if(f==='todo')v=v&&!s.done;if(f==='done')v=v&&!!s.done;if(f==='ko')v=v&&!!s.ko;c.hidden=!v}
for(const sec of document.querySelectorAll('[data-sec]'))sec.hidden=![...sec.querySelectorAll('.t')].some(c=>!c.hidden)}
for(const c of cards){const id=c.dataset.id;const u=(p)=>{S[id]=Object.assign(S[id]||{},p);save();paint()};
c.querySelector('input').addEventListener('change',e=>u({done:e.target.checked}));
c.querySelector('textarea').addEventListener('change',e=>u({note:e.target.value}));
c.querySelector('[data-ko]').addEventListener('click',()=>u({ko:!(S[id]||{}).ko}))}
document.getElementById('q').addEventListener('input',filter);document.getElementById('f').addEventListener('change',filter);
document.getElementById('rst').addEventListener('click',()=>{if(confirm('Effacer toutes vos coches et notes ?')){S={};save();paint()}});
document.getElementById('exp').addEventListener('click',()=>{const rows=cards.map(c=>{const s=S[c.dataset.id]||{};return (s.done?'[x] ':s.ko?'[ECHEC] ':'[ ] ')+c.querySelector('label span').textContent+(s.note?'\\n    note : '+s.note:'')}).join('\\n');
const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows],{type:'text/plain'}));a.download='resultats-recette.txt';a.click()});
paint();
</script></body></html>
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
console.log(`Guide écrit : ${path.relative(process.cwd(), OUT)} (${T.length} tests, ${sections.length} sections)`);
