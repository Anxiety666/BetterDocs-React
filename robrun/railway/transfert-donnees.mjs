#!/usr/bin/env node
// Transfert FACULTATIF des données locales vers la base PostgreSQL de Railway — sans perte, sans écrasement.
//
//   SOURCE_DATABASE_URL=postgresql://robrun:…@localhost:5432/robrun \
//   TARGET_DATABASE_URL=<DATABASE_PUBLIC_URL du service PostgreSQL de Railway> \
//   node railway/transfert-donnees.mjs [--simulation] [--oui]
//
// Garanties :
//  - la base SOURCE n'est jamais modifiée (lecture seule : pg_dump) ;
//  - la base CIBLE doit être totalement VIDE (aucune table) : sinon refus, rien n'est écrit ;
//  - restauration en UNE transaction : tout ou rien ;
//  - comptage des lignes de chaque table avant/après : toute différence = échec explicite ;
//  - une sauvegarde complète (.dump) est conservée en local (ne JAMAIS la versionner : elle contient les données).
// Mots de passe : transmis aux outils PostgreSQL par variables d'environnement (jamais affichés).
// Prérequis : pg_dump, pg_restore et psql dans le PATH (ou PG_BIN_DIR), version >= celle de la base source.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';

const args = new Set(process.argv.slice(2));
const SIMULATION = args.has('--simulation');
const YES = args.has('--oui');

const fail = (msg) => {
  process.stderr.write(`\n✘ ${msg}\n`);
  process.exit(1);
};
const info = (msg) => process.stdout.write(`${msg}\n`);

function parseUrl(name) {
  const raw = process.env[name];
  if (!raw) fail(`Variable ${name} manquante (voir l'en-tête du script).`);
  let u;
  try {
    u = new URL(raw);
  } catch {
    fail(`${name} n'est pas une URL valide.`);
  }
  if (!/^postgres(ql)?:$/.test(u.protocol) || !u.hostname || !u.pathname.slice(1)) {
    fail(`${name} doit être de la forme postgresql://utilisateur:motdepasse@hôte:port/base.`);
  }
  return {
    host: u.hostname,
    port: u.port || '5432',
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    db: decodeURIComponent(u.pathname.slice(1)),
  };
}

const bin = (name) => (process.env.PG_BIN_DIR ? path.join(process.env.PG_BIN_DIR, name) : name);
const connEnv = (c) => ({ ...process.env, PGHOST: c.host, PGPORT: c.port, PGUSER: c.user, PGPASSWORD: c.password, PGDATABASE: c.db });

function run(cmd, cmdArgs, c, label) {
  const r = spawnSync(bin(cmd), cmdArgs, { env: connEnv(c), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error)
    fail(
      `${label} : impossible de lancer « ${cmd} » (${r.error.message}). Installez les outils clients PostgreSQL ou définissez PG_BIN_DIR.`,
    );
  if (r.status !== 0) fail(`${label} a échoué :\n${(r.stderr || '').trim().split('\n').slice(-6).join('\n')}`);
  return r.stdout.trim();
}
const query = (c, sql, label) => run('psql', ['-v', 'ON_ERROR_STOP=1', '--no-psqlrc', '-Atq', '-c', sql], c, label);

function tables(c, label) {
  const out = query(
    c,
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`,
    label,
  );
  return out ? out.split('\n') : [];
}
function counts(c, label) {
  const result = new Map();
  for (const t of tables(c, label)) {
    result.set(t, BigInt(query(c, `SELECT count(*) FROM public."${t.replace(/"/g, '""')}"`, `${label} (${t})`)));
  }
  return result;
}

const source = parseUrl('SOURCE_DATABASE_URL');
const target = parseUrl('TARGET_DATABASE_URL');
if (source.host === target.host && source.port === target.port && source.db === target.db)
  fail('La source et la cible sont la même base : refus.');

info('== Transfert des données ROB RUN vers Railway ==');
info(`Source (lecture seule) : ${source.user}@${source.host}:${source.port}/${source.db}`);
info(`Cible  (doit être vide) : ${target.user}@${target.host}:${target.port}/${target.db}`);

info('\n1/5 Contrôles de connexion et de version…');
const vs = query(source, 'SHOW server_version', 'Connexion à la source');
const vt = query(target, 'SHOW server_version', 'Connexion à la cible');
info(`    PostgreSQL source ${vs} · cible ${vt}`);
const dumpVersion = run('pg_dump', ['--version'], source, 'pg_dump --version');
info(`    ${dumpVersion}`);

info('2/5 La cible est-elle vide ?');
const targetTables = tables(target, 'Lecture de la cible');
if (targetTables.length > 0) {
  fail(
    `La cible contient déjà ${targetTables.length} table(s) (${targetTables.slice(0, 5).join(', ')}…). Refus : rien n'est écrit.\n` +
      "  Si la base Railway est NEUVE (service « migrate » déjà lancé, aucune donnée à garder), voir « Si la cible n'est pas vide » dans docs/GUIDE-RAILWAY.md.",
  );
}
info('    cible vide : OK');

info('3/5 Comptage des lignes de la source…');
const before = counts(source, 'Comptage de la source');
let total = 0n;
for (const [t, n] of before) {
  total += n;
  if (n > 0n) info(`    ${t.padEnd(32)} ${n}`);
}
info(`    ${before.size} tables, ${total} lignes au total`);
if (!before.has('_prisma_migrations')) fail("La source ne contient pas _prisma_migrations : ce n'est pas une base ROB RUN migrée.");

if (SIMULATION) {
  info('\nSimulation terminée : aucune écriture (ni sauvegarde, ni restauration).');
  process.exit(0);
}

if (!YES) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('\nRestaurer ces données dans la cible ? Tapez OUI pour continuer : ');
  rl.close();
  if (answer.trim() !== 'OUI') fail('Annulé : rien n’a été écrit.');
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dumpFile = path.resolve(`robrun-sauvegarde-${stamp}.dump`);
info(`\n4/5 Sauvegarde complète de la source → ${dumpFile}`);
run('pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--file', dumpFile], source, 'pg_dump');
if (!existsSync(dumpFile)) fail('Le fichier de sauvegarde est introuvable.');
info('    sauvegarde écrite (à conserver ; ne jamais la versionner : elle contient les données)');

info('5/5 Restauration dans la cible (une seule transaction : tout ou rien)…');
run(
  'pg_restore',
  ['--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', '--dbname', target.db, dumpFile],
  target,
  'pg_restore',
);

info('    Vérification : comptage des lignes de la cible…');
const after = counts(target, 'Comptage de la cible');
const diffs = [];
for (const [t, n] of before) if (after.get(t) !== n) diffs.push(`${t} : source ${n} ≠ cible ${after.get(t) ?? 'absente'}`);
for (const t of after.keys()) if (!before.has(t)) diffs.push(`${t} : présente dans la cible seulement`);
if (diffs.length > 0) {
  fail(`Écart de données détecté (la sauvegarde ${dumpFile} reste intacte) :\n  ${diffs.join('\n  ')}`);
}
info(`\n✔ Transfert terminé : ${after.size} tables, ${total} lignes identiques à la source.`);
info('  Étape suivante : déployer le service « migrate » (applique les migrations manquantes et configure le rôle robrun_app).');
