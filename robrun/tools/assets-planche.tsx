/**
 * Planche d'inventaire illustré (phase 13.4.1) : les objets du catalogue avec leur silhouette ORIGINALE de classe et leur bordure de rareté, en HTML
 * autonome, puis captures bureau et téléphone. Aucune image du jeu n'est utilisée : chaque case est une illustration originale clairement indiquée.
 * Usage : node node_modules/tsx/dist/cli.mjs tools/assets-planche.tsx <dossier-de-sortie>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

interface Item {
  slug: string;
  name: string;
  category: string;
  type?: string;
  rarity?: number | null;
}
const COLORS = ['#9aa0aa', '#52c48f', '#62aee6', '#a794ee', '#e3a53c', '#e0529c'];
const RARITY = ['Commun', 'Peu commun', 'Rare', 'Épique', 'Légendaire', 'Mythique'];
const CATS: Record<string, string> = {
  weapons: 'Armes',
  'ammo-grenades': 'Munitions et grenades',
  'armor-bags': 'Protections et sacs',
  medicine: 'Médecine',
  'keys-tools': 'Clés et outils',
  drugs: 'Drogues',
  valuables: 'Objets de valeur',
  vehicles: 'Véhicules',
  'car-upgrades': 'Améliorations de véhicule',
  base: 'Construction de base',
};

async function main(): Promise<void> {
  // tsx compile le JSX en mode « classique » (tsconfig jsx: preserve) : React doit être global avant de charger les composants.
  (globalThis as { React?: unknown }).React = React;
  const { Glyph } = await import('../apps/web/src/components/ui/glyphs');
  const { glyphKindOf } = await import('../apps/web/src/lib/glyph-kind');
  const out = resolve(process.argv[2] ?? 'docs/captures-13-4-1');
  mkdirSync(out, { recursive: true });
  const res = await fetch('https://metaforge.app/api/rob-run/items', { headers: { 'User-Agent': 'el-zobium-companion' } });
  const { items } = (await res.json()) as { items: Item[] };
  const sections = Object.keys(CATS).map((c) => {
    const list = items.filter((i) => i.category === c);
    const cells = list
      .map((i) => {
        const col = COLORS[Math.min(Math.max((i.rarity ?? 1) - 1, 0), 5)]!;
        const svg = renderToStaticMarkup(createElement(Glyph, { kind: glyphKindOf(i.type, i.category), className: 'g' }));
        return `<li style="--c:${col}" title="${RARITY[Math.min(Math.max((i.rarity ?? 1) - 1, 0), 5)]}">${svg}<span>${i.name.replace(/&/g, '&amp;')}</span></li>`;
      })
      .join('');
    return `<section id="${c}"><h2>${CATS[c]} <small>${list.length}</small></h2><ul>${cells}</ul></section>`;
  });
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inventaire illustré — ${items.length} objets</title>
<style>
body{margin:0;background:#0f0d13;color:#e9e6ef;font:14px/1.4 system-ui,sans-serif;padding:24px}
h1{font-size:22px;margin:0 0 4px}p.n{color:#9a94a8;margin:0 0 20px;max-width:70ch}
h2{font-size:16px;margin:28px 0 10px}h2 small{color:#9a94a8;font-weight:400}
ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}
li{position:relative;background:#15121a;border:1px solid #ffffff1a;border-radius:12px;padding:10px 6px 8px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;overflow:hidden;min-height:92px}
li::after{content:"";position:absolute;inset:auto 0 0 0;height:3px;background:var(--c)}
li svg{width:100%;height:40px;color:var(--c)}li span{font-size:11px;line-height:1.2}
@media (max-width:520px){body{padding:12px}ul{grid-template-columns:repeat(3,1fr)}}
</style><h1>Inventaire illustré : ${items.length} objets</h1>
<p class="n">Illustrations originales de classe (arme, clé, bijou…), pas des images du jeu. Bordure : rareté lue dans la source. Les images authentiques s'afficheront ici dès qu'une autorisation écrite existera.</p>
${sections.join('')}</html>`;
  writeFileSync(resolve(out, 'inventaire-illustre.html'), html);
  process.stdout.write(`${items.length} objets rendus\n`);
}
void main();
