#!/usr/bin/env node
// Atelier de prévisualisation d'El Zobbot — ÉTAPE 2 : rend les messages construits (messages.json) dans une imitation du thème sombre
// de Discord (ordinateur + téléphone) et capture la galerie. TOUT EST LOCAL : aucun appel à Discord, aucun message réel, aucune base.
// Ce n'est PAS le rendu officiel de Discord : voir docs/ATELIER-APERCU-ELZOBBOT.md (différences connues).
//   node zobbot-preview/render.mjs        (depuis tools/, après build-messages.cts)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

// ZOBBOT_DIR / ZOBBOT_GALLERY : variante « avant »/« après » de la comparaison 13.6.1 (sans les réponses de commandes réelles).
const VARIANT = Boolean(process.env.ZOBBOT_DIR);
const SRC = path.resolve(process.env.ZOBBOT_DIR ?? 'reports/zobbot', 'messages.json');
const GALLERY = path.resolve(process.env.ZOBBOT_GALLERY ?? '../docs/captures-zobbot');
const { messages, generatedFor } = JSON.parse(fs.readFileSync(SRC, 'utf8'));
// Phase 13.3.1 : réponses RÉELLES des commandes de progression (générées par le test apps/web/test/phase1331-discord-preview.test.ts).
const ASSETS_SRC = path.resolve('reports/zobbot/assets-messages.json');
if (!VARIANT && fs.existsSync(ASSETS_SRC)) messages.push(...JSON.parse(fs.readFileSync(ASSETS_SRC, 'utf8')));
const PROGRESSION_SRC = path.resolve('reports/zobbot/progression-messages.json');
if (!VARIANT && fs.existsSync(PROGRESSION_SRC)) messages.push(...JSON.parse(fs.readFileSync(PROGRESSION_SRC, 'utf8')));
// Phase 13.5.1 : identité (accent, emblème, titre, classement enrichi, annonce de niveau) — test apps/web/test/phase1351-discord-complete.test.ts.
const IDENTITY_SRC = path.resolve('reports/zobbot/identity-messages.json');
if (!VARIANT && fs.existsSync(IDENTITY_SRC)) messages.push(...JSON.parse(fs.readFileSync(IDENTITY_SRC, 'utf8')));
fs.mkdirSync(GALLERY, { recursive: true });

/** Vignette d'embed : une icône premium du site (`/icons/<id>-<n>.webp`) est lue sur le disque local (aucun réseau) ; toute autre image reste un cadre de test. */
const ICON_DIR = path.resolve('../apps/web/public/icons');
function thumbHtml(url) {
  const m = /\/icons\/([a-z0-9-]+)\.webp$/.exec(String(url));
  const file = m ? path.join(ICON_DIR, `${m[1]}.webp`) : null;
  if (file && fs.existsSync(file)) {
    const b64 = fs.readFileSync(file).toString('base64');
    return `<img alt="" src="data:image/webp;base64,${b64}" style="float:right;width:80px;height:80px;border-radius:6px;object-fit:contain;margin-left:12px">`;
  }
  return `<div style="float:right;width:64px;height:64px;border-radius:6px;background:#3a3d44;color:#b5bac1;font:10px sans-serif;display:grid;place-items:center;text-align:center;padding:4px;box-sizing:border-box">vignette<br>(image de TEST)</div>`;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sous-ensemble du Markdown de Discord : gras, italique, code, citation, lien masqué ; mentions de rôle/membre en pastille. Le texte est échappé AVANT. */
function md(text) {
  const lines = String(text).split('\n');
  const html = lines.map((line) => {
    let quote = false;
    let l = line;
    if (/^> /.test(l)) {
      quote = true;
      l = l.slice(2);
    }
    l = esc(l)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])\*([^*]+)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
      .replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<span class="lnk">$1</span>')
      .replace(/&lt;@&amp;(\d+)&gt;/g, '<span class="mention">@rôle</span>')
      .replace(/&lt;@(\d+)&gt;/g, '<span class="mention">@membre</span>');
    return quote ? `<div class="quote">${l || '&nbsp;'}</div>` : `<div>${l || '&nbsp;'}</div>`;
  });
  return html.join('');
}

const hex = (n) =>
  `#${Number(n ?? 0x1e1f22)
    .toString(16)
    .padStart(6, '0')}`;

/** Bannière d'embed (`/scenes/discord-<nom>.webp`) lue sur le disque local ; sinon cadre de test. */
const SCENE_DIR = path.resolve('../apps/web/public/scenes');
function imageHtml(url) {
  const m = /\/scenes\/((?:discord|disc)-[a-z0-9-]+)\.webp$/.exec(String(url));
  const file = m ? path.join(SCENE_DIR, `${m[1]}.webp`) : null;
  if (file && fs.existsSync(file)) {
    const b64 = fs.readFileSync(file).toString('base64');
    return `<img alt="" src="data:image/webp;base64,${b64}" style="width:100%;border-radius:4px;display:block">`;
  }
  return `<div style="width:100%;height:120px;border-radius:4px;background:#3a3d44;color:#b5bac1;font:11px sans-serif;display:grid;place-items:center">image (de TEST)</div>`;
}

function embedHtml(e) {
  const fields = (e.fields ?? [])
    .map(
      (f) =>
        `<div class="field${f.inline ? ' inline' : ''}"><div class="fname">${md(f.name)}</div><div class="fval">${md(f.value)}</div></div>`,
    )
    .join('');
  return `<div class="embed" style="border-left-color:${hex(e.color)}">
    ${e.thumbnail?.url ? thumbHtml(e.thumbnail.url) : ''}
    ${e.author ? `<div class="eauthor">${esc(e.author.name)}</div>` : ''}
    ${e.title ? `<div class="etitle">${md(e.title)}</div>` : ''}
    ${e.description ? `<div class="edesc">${md(e.description)}</div>` : ''}
    ${fields ? `<div class="fields">${fields}</div>` : ''}
    ${e.image?.url ? imageHtml(e.image.url) : ''}
    ${e.footer || e.timestamp ? `<div class="efoot">${esc(e.footer?.text ?? '')}${e.footer && e.timestamp ? ' • ' : ''}${e.timestamp ? 'Aujourd’hui à 19:30' : ''}</div>` : ''}
  </div>`;
}

function buttons(components) {
  return (components ?? [])
    .flatMap((row) => row.components ?? [])
    .map(
      (c) =>
        `<span class="btn">${esc(c.label ?? '')}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3h7v7M10 14 21 3M21 14v7H3V3h7"/></svg></span>`,
    )
    .join('');
}

function messageHtml(m) {
  const b = m.body;
  const caption = [m.label, m.styleLabel && `style : ${m.styleLabel}${m.recommended ? ' (recommandé)' : ''}`].filter(Boolean).join(' · ');
  return `<section class="item"><div class="cap">${esc(caption)}</div>
  <div class="msg"><div class="avatar">EZ</div><div class="body">
    <div class="head"><span class="name">El Zobbot</span><span class="tag">BOT</span><span class="time">Aujourd’hui à 19:30</span></div>
    ${b.content ? `<div class="content">${md(b.content)}</div>` : ''}
    ${(b.embeds ?? []).map(embedHtml).join('')}
    ${b.components ? `<div class="btns">${buttons(b.components)}</div>` : ''}
  </div></div></section>`;
}

const css = (phone) => `
*{box-sizing:border-box}body{margin:0;background:#313338;color:#dbdee1;font:14px/1.375 'Helvetica Neue',Arial,sans-serif;padding:${phone ? '12px 10px' : '24px 28px'};width:${phone ? 390 : 820}px}
h1{font:600 15px/1.2 Arial;color:#f2f3f5;margin:0 0 4px}.note{color:#949ba4;font-size:12px;margin:0 0 18px}
.item{margin:0 0 22px}.cap{font:600 11px/1.3 Arial;color:#80848e;text-transform:uppercase;letter-spacing:.04em;margin:0 0 6px;padding-left:${phone ? 0 : 56}px}
.msg{display:flex;gap:${phone ? 10 : 16}px}.avatar{flex:none;width:40px;height:40px;border-radius:50%;background:#1e1f22;color:#e3a53c;font:700 14px/40px Arial;text-align:center;border:2px solid #c0392b}
.body{min-width:0;flex:1}.head{display:flex;align-items:center;gap:6px;margin-bottom:2px}.name{color:#f2f3f5;font-weight:600;font-size:16px}
.tag{background:#5865f2;color:#fff;font:600 10px/15px Arial;padding:0 5px;border-radius:3px}.time{color:#949ba4;font-size:12px}
.content{margin-bottom:4px}.mention{background:rgba(88,101,242,.3);color:#c9cdfb;border-radius:3px;padding:0 2px;font-weight:500}
.embed{max-width:${phone ? 308 : 520}px;background:#2b2d31;border-left:4px solid #1e1f22;border-radius:4px;padding:8px 16px 16px 12px;margin-top:4px;display:grid;gap:8px}
.eauthor{font-size:12px;font-weight:600;color:#f2f3f5}.etitle{font-size:16px;font-weight:700;color:#f2f3f5}.edesc{font-size:14px;color:#dbdee1;overflow-wrap:anywhere}
.fields{display:grid;grid-template-columns:repeat(12,1fr);gap:8px}.field{grid-column:1/-1;min-width:0}.field.inline{grid-column:span ${phone ? 6 : 4}}
.fname{font-weight:700;font-size:14px;color:#f2f3f5;margin-bottom:2px}.fval{font-size:14px;overflow-wrap:anywhere}
.efoot{font-size:12px;color:#b5bac1}.quote{border-left:4px solid #4e5058;padding-left:8px;border-radius:2px}code{background:#1e1f22;border-radius:3px;padding:0 4px;font:13px monospace}
.btns{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}.btn{display:inline-flex;align-items:center;gap:6px;background:#4e5058;color:#fff;font:500 14px/24px Arial;padding:2px 16px;border-radius:3px}
.lnk{color:#00a8fc}`;

const page = (title, note, items, phone) =>
  `<!doctype html><meta charset="utf-8"><style>${css(phone)}</style><h1>${esc(title)}</h1><p class="note">${esc(note)}</p>${items.map(messageHtml).join('')}`;

const NOTE =
  'Aperçu local fictif (valeurs d’exemple) — imitation du thème sombre de Discord, pas le rendu officiel. Rien n’a été envoyé à Discord.';
const groups = [
  ['finance', 'Finances'],
  ['members', 'Membres'],
  ['events', 'Opérations'],
  ['game', 'Jeu'],
  ['tech', 'Technique'],
  ['extra', 'Variantes'],
  ['commands', 'Commandes d’exemple'],
  ['progression', 'Progression et profil'],
  ['identity', 'Identité : accent, emblème, titre, classement, annonces'],
  ['command', 'COMMAND CENTER : annonces d’opération'],
  ['departure', 'Départ collectif'],
  ['reminder', 'Rappels privés'],
  ['assets', 'Visuels du catalogue (image de TEST)'],
  ['manager', 'SERVER MANAGER : panneaux et notifications'],
];
const jobs = [];
for (const [g, label] of groups) {
  const items = messages.filter((m) => m.group === g && (m.kind !== 'automation' || m.recommended || g === 'extra'));
  if (items.length) jobs.push({ file: `groupe-${g}`, title: `El Zobbot — ${label}`, items });
}
// Comparaison des cinq styles de modèles pour trois automatisations représentatives.
for (const key of ['finance_daily', 'game_opening_soon', 'incidents_report']) {
  const items = messages.filter((m) => m.kind === 'automation' && m.automation === key && m.group !== 'extra');
  if (items.length) jobs.push({ file: `styles-${key}`, title: `Cinq styles — ${items[0].label}`, items });
}

const browser = await chromium.launch();
let n = 0;
for (const job of jobs) {
  for (const phone of [false, true]) {
    const ctx = await browser.newContext({ viewport: { width: phone ? 390 : 820, height: 800 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    // Aperçu strictement hors ligne : toute requête réseau est refusée.
    await p.route(/^https?:/, (r) => r.abort());
    await p.setContent(page(job.title, `${NOTE} Généré pour le ${generatedFor.slice(0, 10)}.`, job.items, phone));
    const name = `${job.file}-${phone ? 'telephone' : 'ordinateur'}.png`;
    await p.screenshot({ path: path.join(GALLERY, name), fullPage: true });
    await ctx.close();
    n += 1;
  }
}
await browser.close();
console.log(`${n} captures écrites dans ${path.relative(process.cwd(), GALLERY)} (${jobs.length} planches × 2 formats).`);
