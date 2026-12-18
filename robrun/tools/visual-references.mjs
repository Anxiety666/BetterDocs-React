#!/usr/bin/env node
// Gestion DURABLE des références visuelles (phase 13.2.1). Aucune référence n'est jamais acceptée automatiquement.
//
//   node visual-references.mjs init  [--note "…"]        écrit le manifeste des références existantes (empreintes SHA-256)
//   node visual-references.mjs verify                    contrôle que chaque image correspond au manifeste (modification silencieuse = échec)
//   node visual-references.mjs fingerprint [--progression]  empreinte des données de démonstration (DEMO_DATABASE_URL, base « test ») ; --progression = jeu enrichi des pages PROGRESSION
//   node visual-references.mjs record-progression         enregistre l'empreinte du jeu enrichi (action volontaire, après `npm run progression:demo`)
//   node visual-references.mjs review                    après un échec de `playwright test` : liste les écarts, rassemble attendu/obtenu/diff
//   node visual-references.mjs accept <page…> --reason "…"  régénère CES pages seulement, APRÈS revue, et journalise la décision
//
// Règles : `accept` exige (1) un écart réellement constaté et relu par `review`, (2) un motif de 15 caractères minimum,
// (3) une empreinte de données identique à celle du manifeste (sinon l'écart peut venir des données, pas de l'interface),
// (4) au plus 5 pages par appel. Une référence absente ou différente fait toujours ÉCHOUER la suite : rien n'est masqué.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const REFS = join(ROOT, 'visual', '__references__');
const MANIFEST = join(ROOT, 'visual', 'references.manifest.json');
const JOURNAL = join(ROOT, 'visual', 'REFERENCES-JOURNAL.md');
const RESULTS = join(ROOT, 'reports', 'visual-results.json');
const REVIEW_DIR = join(ROOT, 'reports', 'visual-review');
const MAX_PAGES = 5;

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function listRefs() {
  const out = {};
  if (!existsSync(REFS)) return out;
  for (const project of readdirSync(REFS)) {
    const dir = join(REFS, project);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.png'))) out[`${project}/${f}`] = sha(readFileSync(join(dir, f)));
  }
  return out;
}
const readManifest = () => (existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : null);
function writeManifest(m) {
  writeFileSync(MANIFEST, `${JSON.stringify(m, null, 2)}\n`);
}

/** Empreinte des données de démonstration : comptes et contenu publié (pas d'horodatage, donc stable d'un jour à l'autre). */
function demoFingerprint(withProgression = false) {
  const url = process.env.DEMO_DATABASE_URL;
  if (!url || !/test|demo/i.test(url)) return { value: null, reason: 'DEMO_DATABASE_URL absente ou sans « test »/« demo » dans son nom' };
  const q = (sql) => execFileSync('psql', [url, '-At', '-c', sql], { encoding: 'utf8' }).trim();
  const parts = [
    q('SELECT count(*) FROM "User"'),
    q(`SELECT count(*) FROM "KnowledgeEntry" WHERE status = 'PUBLISHED'`),
    q(`SELECT md5(string_agg(slug, ',' ORDER BY slug)) FROM "KnowledgeEntry" WHERE status = 'PUBLISHED'`),
    q('SELECT count(*) FROM "ClanEvent"'),
    q('SELECT count(*) FROM "Contribution"'),
    q('SELECT count(*) FROM "DiscordRole"'),
    // Phase 13.3.1 : les pages PROGRESSION se comparent sur le jeu de démonstration ENRICHI (npm run progression:demo).
    ...(withProgression
      ? [q('SELECT count(*) FROM "XpEvent"'), q('SELECT count(*) FROM "TrophyAward"'), q('SELECT count(*) FROM "CollectiveGoal"')]
      : []),
  ];
  return { value: sha(parts.join('|')).slice(0, 16), reason: null };
}

function failedFromResults() {
  if (!existsSync(RESULTS)) return [];
  const json = JSON.parse(readFileSync(RESULTS, 'utf8'));
  const failed = new Map();
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const last = t.results?.[t.results.length - 1];
        if (last && last.status !== 'passed' && t.status !== 'expected') {
          const att = (last.attachments ?? []).map((a) => ({ name: a.name, path: a.path })).filter((a) => a.path);
          failed.set(`${t.projectName}/${spec.title}`, {
            project: t.projectName,
            page: spec.title,
            attachments: att,
            error: last.error?.message?.split('\n')[0] ?? '',
          });
        }
      }
    }
    for (const s of suite.suites ?? []) walk(s);
  };
  for (const s of json.suites ?? []) walk(s);
  return [...failed.values()];
}

switch (cmd) {
  case 'init': {
    const refs = listRefs();
    const fp = demoFingerprint();
    writeManifest({
      version: 1,
      createdBy: 'visual-references.mjs init',
      note: flag('note') ?? 'Références antérieures à la phase 13.2.1 : jeu de données et horloge d’origine non enregistrés.',
      browser: 'chromium (version de @playwright/test installée)',
      viewports: { pc: '1440x900', 'iphone-se': 'émulation Chromium', 'pixel-7': 'émulation Chromium' },
      clock: null, // « null » = horloge réelle (références existantes) ; une date ISO fige l'horloge du navigateur à la prochaine régénération
      demoDataFingerprint: fp.value,
      demoDataFingerprintNote: fp.reason ?? 'calculée par `fingerprint`',
      demoMemberId: process.env.DEMO_MEMBER_ID ?? null,
      images: refs,
    });
    console.log(`manifeste écrit : ${Object.keys(refs).length} images`);
    break;
  }
  case 'verify': {
    const m = readManifest();
    if (!m) {
      console.error('Manifeste absent : lancez `init` (action volontaire).');
      process.exit(2);
    }
    const now = listRefs();
    const problems = [];
    for (const [k, h] of Object.entries(m.images)) {
      if (!(k in now)) problems.push(`manquante : ${k}`);
      else if (now[k] !== h) problems.push(`modifiée sans journal : ${k}`);
    }
    for (const k of Object.keys(now)) if (!(k in m.images)) problems.push(`non référencée : ${k}`);
    if (problems.length) {
      console.error(problems.join('\n'));
      process.exit(1);
    }
    console.log(`OK : ${Object.keys(now).length} références conformes au manifeste (v${m.version}).`);
    break;
  }
  case 'record-progression': {
    const m = readManifest();
    if (!m) throw new Error('Manifeste absent : lancez `init`.');
    const fp = demoFingerprint(true);
    if (!fp.value) throw new Error(fp.reason);
    m.demoDataFingerprintProgression = fp.value;
    writeManifest(m);
    console.log(`empreinte du jeu enrichi PROGRESSION enregistrée : ${fp.value}`);
    break;
  }
  case 'fingerprint': {
    const fp = demoFingerprint(args.includes('--progression'));
    if (!fp.value) {
      console.error(fp.reason);
      process.exit(2);
    }
    console.log(fp.value);
    break;
  }
  case 'review': {
    const failed = failedFromResults();
    if (!failed.length) {
      console.log('Aucun écart dans reports/visual-results.json (ou fichier absent : lancez la suite avant).');
      break;
    }
    mkdirSync(REVIEW_DIR, { recursive: true });
    const lines = ['# Revue des écarts visuels', '', 'Relisez chaque image (attendu / obtenu / diff) AVANT toute acceptation.', ''];
    for (const f of failed) {
      const dir = join(REVIEW_DIR, f.project, f.page);
      mkdirSync(dir, { recursive: true });
      for (const a of f.attachments) if (/png$/i.test(a.path)) cpSync(a.path, join(dir, `${a.name.replace(/[^\w.-]/g, '_')}.png`));
      lines.push(`- **${f.project} / ${f.page}** — ${f.error || 'écart de capture'} → \`${relative(ROOT, dir)}\``);
    }
    writeFileSync(join(REVIEW_DIR, 'LISEZ-MOI.md'), `${lines.join('\n')}\n`);
    writeFileSync(
      join(REVIEW_DIR, 'pages.json'),
      JSON.stringify(
        failed.map((f) => f.page),
        null,
        1,
      ),
    );
    console.log(lines.join('\n'));
    break;
  }
  case 'accept': {
    const pages = args.slice(1).filter((a, i, all) => !a.startsWith('--') && !String(all[i - 1] ?? '').startsWith('--'));
    const reason = flag('reason') ?? '';
    const m = readManifest();
    if (!m) throw new Error('Manifeste absent : lancez `init`.');
    if (!pages.length || pages.length > MAX_PAGES) throw new Error(`Indiquez 1 à ${MAX_PAGES} pages (pas de « tout accepter »).`);
    if (reason.trim().length < 15) throw new Error('--reason "…" (15 caractères minimum) : expliquez pourquoi l’écart est voulu.');
    const reviewed = existsSync(join(REVIEW_DIR, 'pages.json')) ? JSON.parse(readFileSync(join(REVIEW_DIR, 'pages.json'), 'utf8')) : [];
    const unknown = pages.filter((p) => !reviewed.includes(p));
    if (unknown.length) throw new Error(`Aucun écart relu pour : ${unknown.join(', ')}. Lancez la suite puis \`review\`.`);
    // Les pages PROGRESSION (13.3.1) se comparent sur le jeu enrichi ; toutes les autres, sur le jeu d'origine. Jamais de mélange dans un appel.
    const isProg = (p) => /^(admin-)?progression/.test(p);
    if (pages.some(isProg) && !pages.every(isProg))
      throw new Error('Ne mélangez pas pages PROGRESSION et autres pages : deux jeux de données distincts.');
    const prog = pages.every(isProg);
    const expected = prog ? m.demoDataFingerprintProgression : m.demoDataFingerprint;
    const fp = demoFingerprint(prog);
    if (prog && !expected) throw new Error('Empreinte du jeu enrichi absente : `record-progression` (après `npm run progression:demo`).');
    if (expected && fp.value !== expected)
      throw new Error(
        `Données de démonstration différentes (${fp.value ?? fp.reason} ≠ ${expected}) : l’écart peut venir des données. Rétablissez-les ou refaites tout le jeu volontairement (init).`,
      );
    const before = listRefs();
    for (const p of pages) {
      const grep = ` ${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
      execFileSync('npx', ['playwright', 'test', '-c', 'playwright.config.mjs', '--update-snapshots', '--grep', grep], {
        cwd: ROOT,
        stdio: 'inherit',
      });
    }
    const after = listRefs();
    const changed = Object.keys(after).filter((k) => before[k] !== after[k]);
    m.images = after;
    m.version += 1;
    writeManifest(m);
    appendFileSync(
      JOURNAL,
      `\n## v${m.version} — ${new Date().toISOString().slice(0, 10)}\n- Pages : ${pages.join(', ')}\n- Motif : ${reason.trim()}\n- Images modifiées : ${changed.join(', ') || 'aucune'}\n- Empreinte des données : ${m.demoDataFingerprint ?? 'non enregistrée'}\n`,
    );
    console.log(`Références régénérées (${changed.length} images). Relisez \`git diff --stat\` et ouvrez les PNG avant de valider.`);
    break;
  }
  default:
    console.error('Commandes : init | verify | fingerprint | review | accept <page…> --reason "…"');
    process.exit(2);
}
