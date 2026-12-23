#!/usr/bin/env node
// Galerie des 495 objets ROB RUN : état de l'image AUTHENTIQUE de chacun. Aucune image n'est téléchargée ni affichée ; aucune
// silhouette générique n'est présentée comme image du jeu. Lit docs/ressources/correspondance-images-*.json (relevé hors ligne).
// Usage : node tools/rob-run-gallery.mjs [--in=docs/ressources/correspondance-images-2026-12-18.json] [--out=docs/galerie-rob-run-495]
import fs from 'node:fs';
import path from 'node:path';
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const IN = arg('in', 'docs/ressources/correspondance-images-2026-12-18.json');
const OUT = arg('out', 'docs/galerie-rob-run-495');
const src = JSON.parse(fs.readFileSync(IN, 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Un objet est « disponible » seulement avec fichier validé + droits établis ; « ambigu » si l'identifiant d'icône n'est pas sûr ; sinon « en attente ». */
const state = (l) => (l.droits === 'ETABLIS' && l.statut === 'VALIDE' ? 'disponible' : l.associationSure ? 'attente' : 'manquante');
const LABEL = { disponible: 'Authentique disponible', attente: 'En attente d’autorisation', manquante: 'Manquante ou ambiguë' };
const rows = src.lignes.map((l) => ({ ...l, etat: state(l) }));
const count = (f) => rows.filter(f).length;
const summary = Object.fromEntries(Object.keys(LABEL).map((k) => [k, count((r) => r.etat === k)]));
const cats = [...new Set(rows.map((r) => r.categorie))].sort();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(
  path.join(OUT, 'etat-495.json'),
  JSON.stringify({ releve: src.releve, total: rows.length, summary, objets: rows }, null, 1),
);
const card = (r) =>
  `<li class="c ${r.etat}" data-cat="${esc(r.categorie)}" data-etat="${r.etat}" data-t="${esc(`${r.nom} ${r.famille ?? ''} ${r.slug}`.toLowerCase())}"><b>${esc(r.nom)}</b><small>${esc(r.categorie)}${r.famille ? ` · famille ${esc(r.famille)}${r.rang ? ` · rang ${r.rang}` : ''}` : ''}</small><em>${LABEL[r.etat]}</em><code>${esc(r.slug)}</code></li>`;
const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Galerie ROB RUN · 495 objets</title>
<style>:root{color-scheme:dark}body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#111214;color:#e8e6e1}header{padding:24px;border-bottom:1px solid #ffffff1a}h1{margin:0 0 4px;font-size:22px;font-weight:500}p{margin:4px 0;color:#a9a69f;max-width:78ch}
.bar{position:sticky;top:0;background:#111214ee;padding:12px 24px;display:flex;flex-wrap:wrap;gap:8px;border-bottom:1px solid #ffffff1a}input,select{background:#1b1c1f;color:inherit;border:1px solid #ffffff22;border-radius:8px;padding:8px 10px;min-height:40px}
ul{list-style:none;margin:0;padding:24px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}.c{border:1px solid #ffffff1a;border-radius:12px;padding:12px;background:#17181b;display:grid;gap:4px}.c b{font-weight:500}.c small,.c code{color:#8f8c85;font-size:12px}.c em{font-style:normal;font-size:12px}
.attente{border-left:3px solid #d79b3d}.manquante{border-left:3px solid #c8564a}.disponible{border-left:3px solid #5fae7a}.k{display:inline-block;margin-right:16px}</style>
<header><h1>Galerie ROB RUN · ${rows.length} objets</h1><p>Relevé du ${esc(src.releve)}. Cette galerie indique l’état de l’image <strong>authentique</strong> de chaque objet. Aucune image du jeu n’est affichée tant qu’aucune autorisation écrite n’existe, et aucune silhouette générique n’est présentée comme une image du jeu.</p>
<p>${Object.entries(LABEL)
  .map(([k, v]) => `<span class="k"><strong>${summary[k]}</strong> ${v}</span>`)
  .join('')}</p></header>
<div class="bar"><input id="q" type="search" placeholder="Rechercher" aria-label="Rechercher"><select id="cat" aria-label="Catégorie"><option value="">Toutes les catégories</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select><select id="etat" aria-label="État"><option value="">Tous les états</option>${Object.entries(
  LABEL,
)
  .map(([k, v]) => `<option value="${k}">${v}</option>`)
  .join('')}</select><span id="n" aria-live="polite"></span></div>
<ul id="l">${rows.map(card).join('')}</ul>
<script>const l=[...document.querySelectorAll('#l li')],q=document.getElementById('q'),c=document.getElementById('cat'),e=document.getElementById('etat'),n=document.getElementById('n');function f(){let k=0;for(const i of l){const ok=(!c.value||i.dataset.cat===c.value)&&(!e.value||i.dataset.etat===e.value)&&(!q.value||i.dataset.t.includes(q.value.toLowerCase()));i.hidden=!ok;k+=ok}n.textContent=k+' objet(s)'}[q,c,e].forEach(x=>x.addEventListener('input',f));f()</script></html>`;
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(JSON.stringify(summary), '->', OUT);
