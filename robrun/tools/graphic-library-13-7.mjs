#!/usr/bin/env node
// Bibliothèque graphique EL ZOBIUM (phase 13.7) : galerie autonome et consultable de TOUTES les ressources graphiques du projet
// (icônes premium, illustrations de classe des 495 objets, emblèmes d'univers, scènes) avec aperçu, emplacements réels dans le code,
// utilité, provenance, statut d'intégration, et taux de couverture (originales / authentiques séparément).
// Hors ligne, lecture seule : aucun appel réseau, aucune génération. Les noms et la marque restent provisoires.
// Usage : node tools/graphic-library-13-7.mjs [--out=docs/bibliotheque-graphique-13-7] [--standalone]
//   --standalone copie les images dans out/img (galerie transportable dans un ZIP).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const OUT = path.join(ROOT, arg('out', 'docs/bibliotheque-graphique-13-7'));
const STANDALONE = process.argv.includes('--standalone');
const J = (p, d = null) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
  } catch {
    return d;
  }
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const manifest = J('apps/web/src/lib/game-icons.manifest.json');
const usage = J('docs/ressources/usage-illustrations-13-7.json', { usage: {}, total: 0, withArt: 0, authentic: 0 });
const provFiles = ['premium-13-4-2', 'premium-13-6-1', 'premium-13-7', 'premium-site-13-7', 'premium-graphics-13-7-1'].map((d) => ({
  d,
  p: J(`assets/illustrations/${d}/provenance.json`, {}),
}));
const prov = {};
for (const { d, p } of provFiles) {
  for (const [id, v] of Object.entries({ ...(p.retenues ?? {}), ...(p.lotsBE ?? {}) })) prov[id] = { ...v, lot: d };
}
const sceneProv = J('apps/web/public/scenes/PROVENANCE.json', { entries: [] }).entries;
const quest = fs.existsSync(path.join(ROOT, 'assets/illustrations/imagegen/depenses-quest.jsonl'))
  ? fs
      .readFileSync(path.join(ROOT, 'assets/illustrations/imagegen/depenses-quest.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
  : [];

// --- Emplacements réels : fichiers source qui référencent l'identifiant (chaîne littérale) ---
const SRC_DIRS = ['apps/web/src', 'packages/core/src', 'apps/bot/src'];
const files = [];
const walk = (d) => {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) {
      if (!['node_modules', '.next'].includes(e.name)) walk(rel);
    } else if (/\.(tsx?|css|json)$/.test(e.name) && !/manifest\.json$/.test(e.name)) files.push(rel);
  }
};
SRC_DIRS.forEach(walk);
const text = new Map(files.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
const placesOf = (id) => {
  const re = new RegExp(`['"\`/]${id.replace(/[-]/g, '\\-')}(?:['"\`.]|-\\d)`);
  return files
    .filter((f) => re.test(text.get(f)))
    .map((f) =>
      f
        .replace(/^apps\/web\/src\//, 'web/')
        .replace(/^packages\/core\/src\//, 'core/')
        .replace(/^apps\/bot\/src\//, 'bot/'),
    );
};
// Familles dont l'identifiant est construit par code (ex. `ecusson-${n}`, `escouade-${clé}`) : repérées par préfixe dans les sources.
const dynamic = [
  ['ecusson-', 'Écusson par palier de niveau (cœur de PROGRESSION, `levelEmblemId`)'],
  ['emb-', 'Emblème d’univers (en-têtes, accueil, menu)'],
  ['univers-', 'Univers (accueil, marche des univers)'],
  ['escouade-', 'Bannières d’escouade (COMMAND CENTER)'],
  ['banniere-', 'Bannières d’escouade (COMMAND CENTER)'],
  ['cadre-', 'Cadres d’avatar (identité)'],
  ['anneau-niveau-', 'Anneaux de niveau (`levelRingIcon`)'],
  ['grade-', 'Grades cosmétiques (`gradeIcon`)'],
  ['trophee-', 'Trophées (PROGRESSION, vitrine)'],
  ['medaille-', 'Médailles (PROGRESSION)'],
  ['distinction-', 'Distinctions par catégorie'],
  ['sceau-', 'Sceaux de saison'],
  ['saison-', 'Saisons'],
  ['notif-', 'Notifications (site et Discord)'],
  ['mission-', 'Types de mission (COMMAND CENTER)'],
  ['jalon-', 'Jalons de série'],
  ['mobile-', 'Compagnon mobile'],
  ['pocket-', 'En partie (POCKET)'],
  ['outil-', 'Outils COMMAND CENTER'],
  ['niveau-', 'Paliers de niveau'],
  ['caisse-', 'Caisses de saison'],
  ['titre-', 'Plaques de titres par rareté'],
  ['erreur-', 'Pages d’erreur'],
  ['vide-', 'États vides'],
  ['recompense-', 'Récompenses'],
  ['defi-', 'Défis'],
  ['identite-', 'Atelier d’identité'],
  ['modele-', 'Modèles d’automatisation'],
  ['regle-', 'Règles d’automatisation'],
  ['academie-', 'ACADEMY'],
  ['cc-', 'COMMAND CENTER'],
  ['clan-', 'Clan'],
  ['profil-', 'Profil'],
];

// --- Ressources ---
const cards = [];
const icons = manifest.available;
for (const id of icons) {
  const isObj = /^(arme|objet)-/.test(id);
  const u = usage.usage?.[id];
  const direct = placesOf(id);
  const dyn = dynamic.find(([p]) => id.startsWith(p));
  const pv = prov[id] ?? {};
  let usageTxt;
  let status;
  if (isObj) {
    usageTxt = u
      ? `Illustration de classe de ${u.count} objet(s) du catalogue (classes : ${u.classes.join(', ')}) — ex. ${u.examples.slice(0, 4).join(', ')}`
      : 'Illustration de classe (non choisie par un objet du catalogue actuel)';
    status = u ? 'intégrée' : 'disponible, non utilisée';
  } else {
    usageTxt = dyn ? dyn[1] : 'Ressource premium';
    status = direct.length || dyn ? 'intégrée' : 'disponible, non utilisée';
  }
  cards.push({
    kind: isObj ? 'Objets du jeu (illustrations de classe)' : 'Icônes, emblèmes et récompenses',
    id,
    src: `apps/web/public/icons/${id}-128.webp`,
    src2: `apps/web/public/icons/${id}-256.webp`,
    usage: usageTxt,
    places: direct,
    prov:
      pv.origine ??
      (isObj
        ? 'illustration originale générée par IA (Quest, Pollinations), non issue du jeu ROB RUN'
        : 'illustration originale générée par IA, non issue du jeu ROB RUN'),
    model:
      pv.modele ??
      pv.model ??
      (isObj
        ? 'z-image-turbo'
        : pv.lot === 'premium-13-4-2' || pv.lot === 'premium-13-6-1'
          ? 'flux.2-pro / z-image-turbo'
          : 'z-image-turbo'),
    lot: pv.lot ?? '—',
    status,
  });
}
const scenes = new Map();
for (const e of sceneProv) scenes.set(e.scene, [...(scenes.get(e.scene) ?? []), e]);
const scenesDir = path.join(ROOT, 'apps/web/public/scenes');
for (const f of fs.readdirSync(scenesDir).filter((n) => n.endsWith('.webp') && !n.endsWith('-tel.webp'))) {
  const name = f.replace(/\.webp$/, '');
  const entry = (scenes.get(name) ?? [])[0] ?? {};
  const places = files
    .filter((p) => new RegExp(`['"\`]${name.replace(/[-]/g, '\\-')}['"\`]`).test(text.get(p)))
    .map((p) => p.replace(/^apps\/web\/src\//, 'web/'));
  cards.push({
    kind: 'Scènes et fonds',
    id: name,
    src: `apps/web/public/scenes/${f}`,
    src2: `apps/web/public/scenes/${f}`,
    usage:
      'Photo d’ambiance d’un univers, d’une carte ou d’un fond' +
      (fs.existsSync(path.join(scenesDir, `${name}-tel.webp`)) ? ' (variante téléphone fournie)' : ''),
    places,
    prov: 'illustration originale générée par IA, jamais une capture du jeu',
    model: entry.model ?? 'z-image-turbo / flux.2-pro',
    lot: entry.job ?? '—',
    status: places.length ? 'intégrée' : 'intégrée (chargée par nom composé)',
  });
}

const kinds = [...new Set(cards.map((c) => c.kind))];
const nUsed = cards.filter((c) => c.status.startsWith('intégrée')).length;
const nUnused = cards.length - nUsed;
const spent13_7 = quest.filter((q) => (q.stage ?? '') === 'site-13-7').reduce((a, q) => a + Number(q.tierSpent ?? 0), 0);

const img = (c, big) => {
  const rel = big ? c.src2 : c.src;
  return STANDALONE ? `img/${path.basename(rel)}` : `../../${rel}`;
};
if (STANDALONE) {
  fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });
  for (const c of cards)
    for (const r of new Set([c.src, c.src2])) fs.copyFileSync(path.join(ROOT, r), path.join(OUT, 'img', path.basename(r)));
}

const body = cards
  .map(
    (c) => `<article class="card" data-kind="${esc(c.kind)}" data-status="${esc(c.status)}" id="r-${esc(c.id)}">
<h3>${esc(c.id)}</h3><p class="meta">${esc(c.kind)} · <b class="${c.status.startsWith('intégrée') ? 'ok' : 'warn'}">${esc(c.status)}</b></p>
<div class="pair"><div class="bg dark"><img src="${img(c, true)}" ${c.kind === 'Scènes et fonds' ? 'width="224" height="150"' : 'width="112" height="112"'} loading="lazy" alt="Aperçu de ${esc(c.id)} sur fond sombre"></div>${
      c.kind === 'Scènes et fonds'
        ? ''
        : `<div class="bg light"><img src="${img(c, true)}" width="112" height="112" loading="lazy" alt="Aperçu de ${esc(c.id)} sur fond clair"></div>`
    }</div>
${c.kind === 'Scènes et fonds' ? '' : `<div class="ladder">${[24, 32, 48, 64].map((s) => `<span class="bg dark"><img src="${img(c, false)}" width="${s}" height="${s}" loading="lazy" alt=""></span>`).join('')}</div>`}
<dl><dt>Utilité</dt><dd>${esc(c.usage)}</dd>
<dt>Emplacements dans le code</dt><dd>${c.places.length ? esc(c.places.slice(0, 6).join(', ')) + (c.places.length > 6 ? ` (+${c.places.length - 6})` : '') : 'chargée par identifiant construit (voir utilité)'}</dd>
<dt>Provenance</dt><dd>${esc(c.prov)}<br><small>modèle : ${esc(c.model)} · lot : ${esc(c.lot)}</small></dd></dl></article>`,
  )
  .join('\n');

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bibliothèque graphique — phase 13.7</title>
<style>
:root{color-scheme:dark;--bg:#101114;--card:#181a1f;--line:#2a2d35;--txt:#e8e8ea;--dim:#a8aab3;--ok:#7bd88f;--warn:#f0b35a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:14px/1.5 system-ui,sans-serif}
header{position:sticky;top:0;z-index:5;background:#101114ee;border-bottom:1px solid var(--line);padding:12px 20px;backdrop-filter:blur(6px)}
h1{font-size:18px;margin:0 0 4px}h3{margin:0;font-size:14px;word-break:break-all}.sub{color:var(--dim);font-size:12px}
nav{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center}
button,input{background:#22252c;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:6px 10px;min-height:36px;font:inherit}button{cursor:pointer}button[aria-pressed=true]{background:#e8e8ea;color:#111}
input{min-width:220px}main{padding:0 20px 60px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}.meta{margin:2px 0 8px;color:var(--dim);font-size:12px}
.pair{display:flex;gap:8px;flex-wrap:wrap}.bg{border-radius:8px;display:grid;place-items:center;padding:8px}.light{background:#eeeef2}.dark{background:#16171b}
.ladder{display:flex;gap:6px;align-items:flex-end;margin:8px 0}.ladder .bg{padding:4px}
dl{margin:8px 0 0;font-size:12px}dt{color:var(--dim);margin-top:6px}dd{margin:0}.ok{color:var(--ok)}.warn{color:var(--warn)}
.sum{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}.sum div{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}.sum b{font-size:20px;display:block}
.hide{display:none}table{border-collapse:collapse;font-size:13px;margin:8px 0}td,th{border:1px solid var(--line);padding:6px 10px;text-align:left}
</style></head><body>
<header><h1>Bibliothèque graphique EL ZOBIUM — phase 13.7</h1><div class="sub">Illustrations originales générées par IA (jamais des images du jeu ROB RUN). Noms et marque provisoires. Hors ligne, lecture seule.</div>
<nav aria-label="Filtres"><input type="search" id="q" placeholder="Rechercher un identifiant" aria-label="Rechercher une ressource"><button type="button" data-k="Toutes" aria-pressed="true">Toutes</button>${kinds.map((k) => `<button type="button" data-k="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}<button type="button" id="unused" aria-pressed="false">Non utilisées seulement</button><span id="count" class="sub" role="status"></span></nav></header>
<main>
<div class="sum"><div><b>${cards.length}</b>ressources</div><div><b>${nUsed}</b>intégrées</div><div><b>${nUnused}</b>disponibles non utilisées</div><div><b>${Object.keys(usage.usage ?? {}).length}</b>illustrations de classe utilisées par les ${usage.total} objets</div></div>
<h2>Couverture des 495 objets du jeu</h2>
<table><tr><th>Type de visuel</th><th>Objets</th><th>Taux</th></tr>
<tr><td>Illustration originale de classe (IA, générique et temporaire)</td><td>${usage.withArt}</td><td>${usage.total ? ((100 * usage.withArt) / usage.total).toFixed(1) : '0'} %</td></tr>
<tr><td>Image authentique du jeu (validée, licence vérifiée)</td><td>${usage.authentic}</td><td>${usage.total ? ((100 * usage.authentic) / usage.total).toFixed(1) : '0'} %</td></tr></table>
<p class="sub">Aucune image authentique n’est déployée tant qu’aucune autorisation écrite n’existe. Les illustrations de classe ne sont jamais présentées comme des images du jeu. Dépense Quest de l’étape « site-13-7 » relevée dans le journal : ${spent13_7.toFixed(3)} pollen (voir RAPPORT-DEPENSES-13-7.md).</p>
<div class="grid" id="grid">
${body}
</div></main>
<script>
const cards=[...document.querySelectorAll('.card')];let kind='Toutes',un=false;const q=document.getElementById('q');
function apply(){const t=q.value.trim().toLowerCase();let n=0;cards.forEach(c=>{const ok=(kind==='Toutes'||c.dataset.kind===kind)&&(!un||c.dataset.status.startsWith('disponible'))&&(!t||c.id.toLowerCase().includes(t));c.classList.toggle('hide',!ok);if(ok)n++});document.getElementById('count').textContent=n+' affichée(s)'}
document.querySelectorAll('button[data-k]').forEach(b=>b.addEventListener('click',()=>{kind=b.dataset.k;document.querySelectorAll('button[data-k]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));apply()}));
document.getElementById('unused').addEventListener('click',e=>{un=!un;e.currentTarget.setAttribute('aria-pressed',String(un));apply()});q.addEventListener('input',apply);apply();
</script></body></html>`;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(
  `bibliothèque 13.7 : ${cards.length} ressources (${nUsed} intégrées, ${nUnused} non utilisées) → ${path.relative(ROOT, OUT)}/index.html`,
);
