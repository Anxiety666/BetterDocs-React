#!/usr/bin/env node
// Bibliothèque graphique EL ZOBIUM (phase 13.6.1) : génère une page HTML autonome qui montre CHAQUE ressource (fond clair et sombre, tailles
// 16→128 px, emplacements, provenance, qualité de détourage, statut, coût) et les ressources MANQUANTES sous forme de cases visibles.
// Hors ligne, lecture seule : aucun appel réseau, aucune génération. Aucun nom ni logo n'est figé (identité provisoire).
// Usage : node tools/graphic-library.mjs [--out=docs/bibliotheque-graphique-13-6-1] [--standalone]   (--standalone copie les images dans out/img)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const OUT = path.join(ROOT, arg('out', 'docs/bibliotheque-graphique-13-6-1'));
const STANDALONE = process.argv.includes('--standalone');
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const audit = J('docs/ressources/audit-icones-13-6-1.json');
const quality = J('docs/ressources/qualite-detourage-13-6-1.json').icones;
const dir = J('docs/ressources/direction-artistique-13-6-1.json');
const p0 = J('assets/illustrations/premium-13-4-2/provenance.json');
const p1 = J('assets/illustrations/premium-13-6-1/provenance.json');
const retouches = J('assets/illustrations/premium-13-6-1/retouches-anciennes.json').icones;
const prov = { ...p0.retenues, ...p1.retenues };
const questIds = new Set(
  Object.entries(p1.retenues)
    .filter(([, v]) => v.job === 'quest')
    .map(([k]) => k),
);
const lotA = new Set(Object.keys(p1.retenues).filter((k) => !questIds.has(k)));
const retainedNew = new Set(Object.keys(p1.retenues));
const catOf = (id) =>
  ({
    univers: 'Univers',
    cc: 'COMMAND CENTER',
    niveau: 'Niveaux',
    medaille: 'Médailles',
    trophee: 'Trophées',
    titre: 'Titres',
    defi: 'Défis',
    recompense: 'Récompenses',
    profil: 'Profil',
    academie: 'ACADEMY',
    clan: 'Clan',
    vide: 'États vides',
    erreur: 'Erreurs',
    notif: 'Notifications',
    bot: 'Discord',
  })[id.split('-')[0]] ?? 'Divers';
const COST_SHEET = 0.05625; // planche 2×2 à 4 MP (mesuré) ; 4 icônes par planche
const costOf = (id) => (questIds.has(id) ? 0.1365 / 28 : lotA.has(id) ? 0.14625 / 8 : COST_SHEET / 4);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const img = (id, s) => `${STANDALONE ? 'img' : '../../apps/web/public/icons'}/${id}-${s}.webp`;
if (STANDALONE) {
  fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });
  for (const r of audit.rows)
    for (const s of [128, 256])
      fs.copyFileSync(path.join(ROOT, 'apps/web/public/icons', `${r.id}-${s}.webp`), path.join(OUT, 'img', `${r.id}-${s}.webp`));
}
const SUBST = (id) => {
  if (id.startsWith('mission-')) return 'cc-missions';
  if (id.startsWith('notif-')) return 'notif-cloche';
  if (id.startsWith('pocket-')) return 'cc-operations';
  if (id.startsWith('identite-')) return 'profil-cadre-vitrine';
  if (id.startsWith('grade-')) return 'niveau-3';
  if (id.startsWith('anneau-')) return 'niveau-1';
  if (id.startsWith('saison-')) return 'trophee-saison';
  if (id === 'defi-evenement') return 'defi-saison';
  if (id === 'objectif-collectif-atteint') return 'clan-objectif';
  if (id === 'banniere-escouade') return 'cc-escouades';
  return 'recompense-coffre';
};
const prompts = Object.fromEntries(
  (() => {
    try {
      return J('tools/imagegen/premium-prompts-13-6-1.json').planches.flatMap((p) => p.icones.map((i) => [i, p]));
    } catch {
      return [];
    }
  })(),
);

const cards = audit.rows
  .map((r) => {
    const q = quality[r.id] ?? {};
    const pv = prov[r.id] ?? {};
    const ret = retouches[r.id];
    const needs = (q.defauts?.length ?? 0) > 0 || (r.variantes ?? 0) < 7;
    const status = questIds.has(r.id)
      ? 'Retenue (lots B à E, crédits Quest)'
      : lotA.has(r.id)
        ? 'Retenue (lot A 13.6.1)'
        : 'Retenue (13.4.2)';
    const places = [...new Set([...(r.utiliseePar ?? []), ...(r.referencesDirectes ?? [])].map((f) => f.split('/').pop()))];
    return `<article class="card" data-cat="${esc(catOf(r.id))}" data-need="${needs ? 1 : 0}" data-lot="${questIds.has(r.id) ? 'B-E' : lotA.has(r.id) ? 'A' : '13.4.2'}" id="${r.id}">
<h3>${esc(r.id)}</h3><p class="meta">${esc(catOf(r.id))} · ${esc(status)}</p>
<div class="pair"><div class="bg light"><img src="${img(r.id, STANDALONE ? 256 : 256)}" width="128" height="128" alt="${esc(r.id)} sur fond clair" loading="lazy"></div><div class="bg dark"><img src="${img(r.id, 256)}" width="128" height="128" alt="${esc(r.id)} sur fond sombre" loading="lazy"></div></div>
<div class="ladder">${[16, 24, 32, 48, 64].map((s) => `<span class="bg dark"><img src="${img(r.id, 128)}" width="${s}" height="${s}" alt=""></span>`).join('')}${[16, 32].map((s) => `<span class="bg light"><img src="${img(r.id, 128)}" width="${s}" height="${s}" alt=""></span>`).join('')}</div>
<dl><dt>Emplacements</dt><dd>${places.length ? esc(places.join(', ')) : 'aucun emplacement direct'}${r.constantes?.length ? `<br><small>constantes : ${esc(r.constantes.join(', '))}</small>` : ''}</dd>
<dt>Provenance</dt><dd>${esc(pv.modele ?? 'flux.2-pro')} · planche ${esc(pv.promptId ?? '?')} · graine ${esc(pv.graine ?? '?')}<br><small>illustration originale générée par IA, jamais une image du jeu · sha256 ${esc((pv.sha256Original ?? '').slice(0, 12))}…</small></dd>
<dt>Détourage</dt><dd class="${q.qualite === 'bonne' ? 'ok' : 'warn'}">${esc(q.qualite ?? 'n.d.')} · frange ${q.frange ?? 'n.d.'} · encoches ${q.encoches ?? 'n.d.'} · remplissage ${q.remplissage ?? 'n.d.'}${ret ? ` · <b>retouchée en 13.6.1</b> (${esc(Object.keys(ret.resultat).join(', '))})` : ''}</dd>
<dt>Validation</dt><dd>${esc(pv.revueHumaine ?? 'retenue')} (relecture visuelle fond clair et sombre, 16→128 px)</dd>
<dt>Coût de génération</dt><dd>≈ ${costOf(r.id).toFixed(5)} pollen (part de planche)</dd>
<dt>À améliorer</dt><dd class="${needs ? 'warn' : 'ok'}">${needs ? esc([...(q.defauts ?? []), (r.variantes ?? 0) < 7 ? 'variantes manquantes' : ''].filter(Boolean).join(', ')) : 'rien à signaler'}</dd></dl></article>`;
  })
  .join('\n');

const missing = dir.icones
  .filter((i) => !retainedNew.has(i.id) && !(i.phase ?? '').includes('remplacement'))
  .map(
    (i) => `<article class="card miss" data-cat="Manquantes" data-lot="${i.lot}" id="m-${i.id}">
<h3>${esc(i.id)}</h3><p class="meta">Manquante · lot ${i.lot} · priorité P${i.priorite} · ${esc(i.categorie)}</p>
<div class="pair"><div class="bg slot"><span>à générer</span></div><div class="bg slot reuse"><img src="${img(SUBST(i.id), 128)}" width="96" height="96" alt="" ><small>en attendant : ${esc(SUBST(i.id))}</small></div></div>
<dl><dt>Usage prévu</dt><dd>${esc(i.usage)}</dd><dt>Sujet (prompt)</dt><dd><small>${esc(i.sujet)}</small></dd><dt>Coût prévisionnel</dt><dd>≈ ${(COST_SHEET / 4).toFixed(5)} pollen (planche 2×2 de 4 icônes à 0,05625)</dd><dt>Statut</dt><dd class="warn">préparée, jamais lancée : autorisation et recharge nécessaires</dd></dl></article>`,
  )
  .join('\n');

const reuse = dir.reutilisation
  .map((r) => `<tr><td>${esc(r.element)}</td><td>${esc(r.decision)}</td><td><code>${esc(r.identifiants)}</code></td></tr>`)
  .join('\n');
const cats = ['Toutes', ...new Set(audit.rows.map((r) => catOf(r.id))), 'Manquantes'];
const nNeed = audit.rows.filter((r) => (quality[r.id]?.defauts?.length ?? 0) > 0).length;
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bibliothèque graphique — phase 13.6.1</title>
<style>
:root{color-scheme:dark;--bg:#101114;--card:#181a1f;--line:#2a2d35;--txt:#e8e8ea;--dim:#a2a4ad;--ok:#7bd88f;--warn:#f0b35a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:14px/1.5 system-ui,sans-serif}
header{position:sticky;top:0;z-index:5;background:#101114ee;border-bottom:1px solid var(--line);padding:12px 20px;backdrop-filter:blur(6px)}
h1{font-size:18px;margin:0 0 4px}h2{margin:32px 20px 8px}h3{margin:0;font-size:14px;word-break:break-all}
.sub{color:var(--dim);font-size:12px}nav{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
button{background:#22252c;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:6px 10px;min-height:32px;cursor:pointer}button[aria-pressed=true]{background:#e8e8ea;color:#101114}
main{padding:0 20px 60px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}.meta{margin:2px 0 8px;color:var(--dim);font-size:12px}
.pair{display:flex;gap:8px}.bg{border-radius:8px;display:grid;place-items:center;padding:8px}.light{background:#eeeef2}.dark{background:#16171b}
.ladder{display:flex;gap:6px;align-items:flex-end;margin:8px 0}.ladder .bg{padding:4px}
dl{margin:8px 0 0;font-size:12px}dt{color:var(--dim);margin-top:6px}dd{margin:0}.ok{color:var(--ok)}.warn{color:var(--warn)}
.miss{border-style:dashed}.slot{width:128px;min-height:128px;border:2px dashed #555;background:repeating-linear-gradient(45deg,#1b1d22,#1b1d22 8px,#20232a 8px,#20232a 16px);color:var(--dim);text-align:center}
.slot.reuse{border-color:#3b3e47}.slot small{display:block;font-size:10px;max-width:110px}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.sum{display:flex;gap:12px;flex-wrap:wrap;margin:12px 20px}.sum div{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}.sum b{font-size:20px;display:block}
.hide{display:none}
</style></head><body>
<header><h1>Bibliothèque graphique EL ZOBIUM — phase 13.6.1</h1><div class="sub">Illustrations originales générées par IA (jamais des images du jeu). Noms et marque provisoires. Hors ligne, rien n'est envoyé ni généré par cette page.</div>
<nav aria-label="Filtres">${cats.map((c, i) => `<button type="button" data-f="${esc(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`).join('')}<button type="button" id="need" aria-pressed="false">À améliorer seulement</button></nav></header>
<main>
<div class="sum"><div><b>${audit.rows.length}</b>ressources retenues</div><div><b>${dir.icones.filter((i) => !retainedNew.has(i.id) && !(i.phase ?? '').includes('remplacement')).length}</b>manquantes</div><div><b>${nNeed}</b>à retoucher</div><div><b>0,14625</b>pollen payant (lot A, plafond 0,16875) + <b>0,1365</b>pollen Quest (lots B à E)</div><div><b>1,81375 / 1,90</b>cumul payant mesuré</div></div>
<h2>Ressources existantes et manquantes</h2>
<div class="grid" id="grid">
${cards}
${missing}
</div>
<h2>Réutilisation avant génération</h2><div style="margin:0 20px"><table><tr><th>Élément</th><th>Décision</th><th>Identifiants</th></tr>${reuse}</table></div>
</main>
<script>
const cards=[...document.querySelectorAll('.card')];let cat='Toutes',need=false;
function apply(){cards.forEach(c=>{const okCat=cat==='Toutes'||c.dataset.cat===cat;const okNeed=!need||c.dataset.need==='1';c.classList.toggle('hide',!(okCat&&okNeed))})}
document.querySelectorAll('button[data-f]').forEach(b=>b.addEventListener('click',()=>{cat=b.dataset.f;document.querySelectorAll('button[data-f]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));apply()}));
document.getElementById('need').addEventListener('click',e=>{need=!need;e.currentTarget.setAttribute('aria-pressed',String(need));apply()});
</script></body></html>`;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(
  `bibliothèque : ${audit.rows.length} ressources, ${dir.icones.filter((i) => !retainedNew.has(i.id)).length} manquantes → ${path.relative(ROOT, OUT)}/index.html`,
);
