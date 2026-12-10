/**
 * Aperçu hors ligne (phase 12.6) : génère une page HTML qui montre, comme dans Discord, le message de CHAQUE automatisation avec son
 * modèle recommandé, plus quelques messages d'El Zobbot. Aucune base, aucun envoi, valeurs fictives uniquement.
 * Usage : npx tsx scripts/preview-phase126.ts [--md]   (écrit docs/captures-phase-12-6/apercu-messages.html ; --md : tableau du rapport)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { AUTOMATIONS, buildCustomSample, presetAdvice, presetPatch, recommendedStyle, PRESET_STYLE_LABELS } from '../packages/core/src';
import { helpEmbed } from '../apps/bot/src/commands/embeds';
import { COMMANDS } from '../packages/core/src';

interface E {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
  author?: { name: string };
}
const esc = (t: string) =>
  t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>');
const hex = (n = 0x95a5a6) => `#${n.toString(16).padStart(6, '0')}`;
const card = (
  e: E,
  buttons: string[] = [],
  tag = '',
) => `<div class="msg"><div class="tag">${esc(tag)}</div><div class="embed" style="border-left-color:${hex(e.color)}">
${e.author ? `<div class="author">${esc(e.author.name)}</div>` : ''}${e.title ? `<div class="title">${esc(e.title)}</div>` : ''}
${e.description ? `<div class="desc">${esc(e.description)}</div>` : ''}
${e.fields?.length ? `<div class="fields">${e.fields.map((f) => `<div class="f${f.inline ? ' in' : ''}"><b>${esc(f.name)}</b><br>${esc(f.value)}</div>`).join('')}</div>` : ''}
${e.footer ? `<div class="foot">${esc(e.footer.text)}</div>` : ''}</div>${buttons.length ? `<div class="btns">${buttons.map((b) => `<span class="btn">${esc(b)} ↗</span>`).join('')}</div>` : ''}</div>`;

const now = new Date('2027-01-15T18:00:00Z');
const rows: string[] = [];
const md: string[] = [
  '| Clé | Modèle | Titre | Couleur | Fréquence | Horaire | Seuils | Mention | Bouton |',
  '|---|---|---|---|---|---|---|---|---|',
];
for (const def of AUTOMATIONS) {
  const style = recommendedStyle(def);
  const patch = presetPatch(def.key, style)!;
  const advice = presetAdvice(def.key)!;
  const msg = buildCustomSample(
    def,
    'EL ZOBIUM',
    { title: patch.title ?? null, body: patch.body ?? null, color: patch.color ?? null, mentionRoleIds: [], delivery: 'full' },
    now,
  );
  const e = msg.embeds[0] as E;
  rows.push(card(e, [advice.link.label], `${def.key} — ${PRESET_STYLE_LABELS[style].label}`));
  md.push(
    `| \`${def.key}\` | ${PRESET_STYLE_LABELS[style].label} | ${patch.title} | \`${hex(patch.color ?? undefined)}\` | ${advice.frequency} | ${advice.schedule} | ${advice.thresholds || '—'} | ${advice.mention} | ${advice.link.label} |`,
  );
}
const all = COMMANDS.map((spec) => ({ spec, available: true as const }));
const help = (view: 'home' | 'start' | number) => helpEmbed(all, 0, 'https://clan.example', { userId: '740000000000000401', view });
const bot = [help('home'), help('start'), help(4)].map((h, i) =>
  card(
    h.embed as E,
    h.components.flatMap((r) => r.components).map((b) => b.label ?? (b.type === 3 ? '▾ Choisir une catégorie' : '')),
    `/aide — ${['accueil', 'premiers pas', 'ZOBIUM'][i]}`,
  ),
);

const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Aperçu des messages EL ZOBIUM</title><style>
body{background:#313338;color:#dbdee1;font:15px/1.4 system-ui,sans-serif;margin:0;padding:24px}h1,h2{font-weight:500}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:20px}.msg{max-width:520px}.tag{font-size:11px;color:#949ba4;margin-bottom:4px;font-family:monospace}
.embed{background:#2b2d31;border-left:4px solid;border-radius:4px;padding:10px 14px}.author{font-size:12px;color:#b5bac1}.title{font-weight:600;color:#fff;margin:2px 0}
.desc{font-size:14px}.fields{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px;font-size:13px}.f:not(.in){grid-column:1/-1}.foot{font-size:12px;color:#949ba4;margin-top:8px}
.btns{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}.btn{background:#4e5058;border-radius:4px;padding:4px 10px;font-size:13px}</style>
<h1>Messages d’automatisation (modèle recommandé, valeurs fictives)</h1><div class="grid">${rows.join('')}</div>
<h2>El Zobbot — /aide</h2><div class="grid">${bot.join('')}</div></html>`;
mkdirSync('docs/captures-phase-12-6', { recursive: true });
writeFileSync('docs/captures-phase-12-6/apercu-messages.html', html);
if (process.argv.includes('--md')) writeFileSync('docs/captures-phase-12-6/automatisations.md', `${md.join('\n')}\n`);
console.log(`${AUTOMATIONS.length} automatisations rendues`);
