#!/usr/bin/env node
// RECETTE EL ZOBIUM — chef d'orchestre unique (Windows, macOS, Linux). Lancé par « recette.cmd » ou directement :
//
//   node scripts/recette.mjs demo        Site + faux Discord + base JETABLE de données FICTIVES (aucun compte Discord requis)
//   node scripts/recette.mjs test        Site + bot sur un VRAI serveur Discord de TEST (fichier .env.recette, jamais le serveur principal)
//   node scripts/recette.mjs stop        Arrête ce que cet outil a démarré (jamais autre chose)
//   node scripts/recette.mjs verifier    Contrôle les prérequis, ne démarre rien
//   node scripts/recette.mjs bibliotheque | guide    Ouvre la bibliothèque graphique (425 ressources) | le guide de test interactif
//
// Options : --sans-docker --db-url=postgresql://…/<base dont le nom contient « test »>   (base déjà disponible, sans Docker)
//           --sans-donnees   (demo : ne charge pas les jeux de données fictifs, base vide)
//
// Garde-fous : la base de recette est séparée de celle du développement (port 5442, nom « robrun_recette_test ») ; le mode démo n'utilise
// aucun secret réel (toutes les variables Discord sont fixées par cet outil et priment sur votre .env) ; le mode test refuse le serveur
// Discord principal ; rien n'est supprimé hors de la base de recette ; aucun message n'est envoyé sans action explicite dans l'interface.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGS = path.join(ROOT, 'recette-logs');
const PIDS = path.join(LOGS, 'pids.json');
const COMPOSE = 'docker-compose.recette.yml';
const WIN = process.platform === 'win32';
const SITE_PORT = 3000;
const FAKE_PORT = 4010;
const DB_PORT = 5442;
const DB_NAME = 'robrun_recette_test';
const DB_PASSWORD = 'recette_locale_seulement';
const DEFAULT_DB_URL = `postgresql://robrun:${DB_PASSWORD}@localhost:${DB_PORT}/${DB_NAME}`;

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith('--')) ?? 'aide';
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};

const c = { ok: '\u001b[32m', warn: '\u001b[33m', err: '\u001b[31m', title: '\u001b[36m', off: '\u001b[0m' };
const say = (s = '') => console.log(s);
const title = (s) => say(`\n${c.title}== ${s}${c.off}`);
const ok = (s) => say(`  ${c.ok}[OK]${c.off}        ${s}`);
const warn = (s) => say(`  ${c.warn}[ATTENTION]${c.off} ${s}`);
function fail(problem, action) {
  say(`\n  ${c.err}[ERREUR]${c.off}  ${problem}`);
  if (action) say(`            -> ${action}`);
  say('\n  Rien n\u2019a été supprimé hors de la base de recette. Corrigez le point ci-dessus puis relancez.\n');
  process.exit(1);
}

// ---------------------------------------------------------------------------------------------------------------------
// Utilitaires système
function run(cmd, cmdArgs, { env = process.env, cwd = ROOT, quiet = false } = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd, env, encoding: 'utf8', shell: WIN, stdio: quiet ? 'pipe' : 'inherit' });
  return { status: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
const has = (cmd) => run(WIN ? 'where' : 'which', [cmd], { quiet: true }).status === 0;

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

async function waitFor(url, label, seconds, accept = (r) => r.ok) {
  for (let i = 0; i < seconds / 2; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (accept(r)) return true;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  warn(`${label} ne répond pas après ${seconds} s : lisez ${path.join('recette-logs', '*.log')}.`);
  return false;
}

function readPids() {
  try {
    return JSON.parse(fs.readFileSync(PIDS, 'utf8'));
  } catch {
    return {};
  }
}
function savePid(name, pid) {
  fs.mkdirSync(LOGS, { recursive: true });
  const all = readPids();
  all[name] = pid;
  fs.writeFileSync(PIDS, JSON.stringify(all, null, 2));
}

/** Démarre un processus qui survit à cette fenêtre ; sortie dans recette-logs/<nom>.log ; PID mémorisé pour « stop ». */
function startBackground(name, cmd, cmdArgs, env) {
  fs.mkdirSync(LOGS, { recursive: true });
  const fd = fs.openSync(path.join(LOGS, `${name}.log`), 'w');
  const child = spawn(cmd, cmdArgs, { cwd: ROOT, env, detached: true, stdio: ['ignore', fd, fd], shell: WIN, windowsHide: true });
  child.unref();
  savePid(name, child.pid);
  return child.pid;
}

function killTree(pid) {
  if (WIN) run('taskkill', ['/PID', String(pid), '/T', '/F'], { quiet: true });
  else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        /* déjà arrêté */
      }
    }
  }
}

function openInBrowser(target) {
  if (WIN) spawn('cmd', ['/c', 'start', '""', target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
}

// ---------------------------------------------------------------------------------------------------------------------
// Base de données de recette
function parseDbUrl(url) {
  const m = /^postgres(?:ql)?:\/\/([^:@/]+):([^@/]*)@([^:/]+):(\d+)\/([A-Za-z0-9_]+)$/.exec(url);
  if (!m) return null;
  return { user: m[1], password: m[2], host: m[3], port: m[4], db: m[5] };
}

function checkDbUrl(url) {
  const p = parseDbUrl(url);
  if (!p) fail('URL de base illisible.', 'Format attendu : postgresql://utilisateur:motdepasse@localhost:5442/robrun_recette_test');
  if (!['localhost', '127.0.0.1'].includes(p.host)) fail('La base de recette doit être locale (localhost).', 'Corrigez DATABASE_URL.');
  if (!/test/i.test(p.db))
    fail(
      `Le nom de la base (${p.db}) doit contenir « test » : la base de recette est vidée à chaque démonstration.`,
      'Choisissez un nom comme robrun_recette_test.',
    );
  if (p.db === 'robrun')
    fail('La base « robrun » est celle de votre développement : elle ne sert jamais à la recette.', 'Utilisez robrun_recette_test.');
  return p;
}

function resetDatabase(p, dockerMode) {
  const sql = [`DROP DATABASE IF EXISTS "${p.db}" WITH (FORCE)`, `CREATE DATABASE "${p.db}"`];
  const psqlArgs = ['-U', p.user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...sql.flatMap((s) => ['-c', s])];
  if (dockerMode) return run('docker', ['compose', '-f', COMPOSE, 'exec', '-T', 'postgres', 'psql', ...psqlArgs]).status === 0;
  return run('psql', ['-h', p.host, '-p', p.port, ...psqlArgs], { env: { ...process.env, PGPASSWORD: p.password } }).status === 0;
}

async function prepareDatabase(dbUrl, dockerMode, { reset }) {
  const p = checkDbUrl(dbUrl);
  if (dockerMode) {
    if (!has('docker'))
      fail('Docker est introuvable.', 'Installez Docker Desktop (https://www.docker.com/products/docker-desktop/) puis lancez-le.');
    if (run('docker', ['info'], { quiet: true }).status !== 0)
      fail('Docker est installé mais ne répond pas.', 'Lancez Docker Desktop, attendez la baleine verte, puis relancez.');
    if (run('docker', ['compose', '-f', COMPOSE, 'up', '-d']).status !== 0)
      fail('« docker compose up » a échoué.', `Le port ${DB_PORT} est-il déjà utilisé ? Lisez le message ci-dessus.`);
    let ready = false;
    for (let i = 0; i < 30 && !ready; i++) {
      ready =
        run('docker', ['compose', '-f', COMPOSE, 'exec', '-T', 'postgres', 'pg_isready', '-U', 'robrun'], { quiet: true }).status === 0;
      if (!ready) await new Promise((r) => setTimeout(r, 2000));
    }
    if (!ready) fail('PostgreSQL ne répond pas après 60 secondes.', `docker compose -f ${COMPOSE} logs postgres`);
  } else if (!has('psql'))
    fail('« psql » est introuvable (mode --sans-docker).', 'Installez les outils client PostgreSQL ou retirez --sans-docker.');
  if (reset) {
    if (!resetDatabase(p, dockerMode))
      fail(`Impossible de recréer la base ${p.db}.`, 'Vérifiez l\u2019utilisateur et le mot de passe de la base.');
    ok(`Base ${p.db} recréée vide (jetable)`);
  }
  const env = { ...process.env, DATABASE_URL: dbUrl };
  if (run('npm', ['run', '--silent', 'db:migrate:deploy'], { env }).status !== 0)
    fail('Les migrations ont échoué.', 'Lisez le message ci-dessus.');
  ok('Migrations appliquées');
  return env;
}

// ---------------------------------------------------------------------------------------------------------------------
// Prérequis
function checkPrerequisites({ needDocker }) {
  title('Prérequis');
  if (!has('node')) fail('Node.js est introuvable.', 'Installez Node.js 22 (LTS) : https://nodejs.org/fr/download');
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) fail(`Node.js ${process.versions.node} est trop ancien (22 ou plus requis).`, 'Installez Node.js 22 (LTS).');
  ok(`Node.js ${process.versions.node}`);
  if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
    say('  node_modules absent : npm install (quelques minutes la première fois)…');
    if (run('npm', ['install']).status !== 0) fail('npm install a échoué.', 'Vérifiez le réseau et l\u2019espace disque.');
  }
  ok('Dépendances installées');
  if (needDocker) ok(has('docker') ? 'Docker trouvé' : 'Docker INTROUVABLE (nécessaire sauf --sans-docker)');
}

async function checkPorts(ports) {
  for (const [port, what] of ports) {
    if (!(await portFree(port)))
      fail(
        `Le port ${port} (${what}) est déjà utilisé.`,
        'Fermez le programme concerné, ou lancez « recette.cmd » puis « Tout arrêter » si c\u2019est une recette précédente.',
      );
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Mode démonstration
function demoEnv(base) {
  return {
    ...base,
    NODE_ENV: 'development',
    FAKE_DISCORD_PORT: String(FAKE_PORT),
    E2E_SEED_DEMO: '1',
    E2E_SEED_HEARTBEAT: '1',
    DISCORD_CLIENT_ID: '111111111111111112',
    DISCORD_CLIENT_SECRET: 'demo-client-secret-0123456789abcdef',
    DISCORD_BOT_TOKEN: 'demo-bot-token-0123456789abcdefghij',
    DISCORD_GUILD_ID: '111111111111111111',
    DISCORD_REDIRECT_URI: `http://localhost:${SITE_PORT}/api/auth/callback`,
    ADMIN_DISCORD_USER_IDS: '900000000000000001',
    SESSION_SECRET: 'demo-session-secret-0123456789abcdefghijklmnop',
    DISCORD_API_BASE_URL: `http://localhost:${FAKE_PORT}`,
    DISCORD_AUTHORIZE_URL: `http://localhost:${FAKE_PORT}/oauth2/authorize`,
    // Rien ne sort : ni modèle de langage, ni second avis sémantique, ni sauvegarde chiffrée.
    LLM_ENABLED: 'off',
    ASSISTANT_SEMANTIC: 'off',
  };
}

async function demo() {
  const dockerMode = !flag('sans-docker');
  const dbUrl = dockerMode ? DEFAULT_DB_URL : option('db-url');
  if (!dbUrl) fail('--sans-docker exige --db-url=postgresql://…/<base dont le nom contient « test »>.');
  checkPrerequisites({ needDocker: dockerMode });
  await checkPorts([
    [SITE_PORT, 'site'],
    [FAKE_PORT, 'faux Discord'],
  ]);
  title('1/5  Base de données de démonstration (jetable, données fictives)');
  const env = demoEnv(await prepareDatabase(dbUrl, dockerMode, { reset: true }));

  title('2/5  Faux Discord (TEST UNIQUEMENT : aucun contact avec le vrai Discord)');
  startBackground('faux-discord', 'npx', ['tsx', 'test-support/fake-discord-server.ts'], env);
  if (!(await waitFor(`http://localhost:${FAKE_PORT}/oauth2/authorize`, 'Le faux Discord', 60)))
    fail('Le faux Discord ne démarre pas.', 'Lisez recette-logs/faux-discord.log');
  ok(`Faux Discord prêt sur http://localhost:${FAKE_PORT}`);

  title('3/5  Données fictives');
  if (flag('sans-donnees')) warn('Base laissée vide (--sans-donnees).');
  else {
    const seeds = [
      ['Encyclopédie (523 objets + 154 fiches rédigées)', ['run', '--silent', 'wiki:import'], env],
      [
        'PROGRESSION (6 profils fictifs, objectifs, défi, saison)',
        ['run', '--silent', 'progression:demo'],
        { ...env, DEMO_DATABASE_URL: dbUrl },
      ],
      [
        'COMMAND CENTER (14 membres, 3 escouades, 6 opérations, départ collectif)',
        ['run', '--silent', 'command:demo'],
        { ...env, DEMO_DATABASE_URL: dbUrl },
      ],
    ];
    for (const [label, a, e] of seeds) {
      say(`  … ${label}`);
      if (run('npm', a, { env: e, quiet: true }).status !== 0)
        warn(`Échec : ${label} (la démonstration reste utilisable ; voir « npm ${a.join(' ')} »).`);
      else ok(label);
    }
  }

  title('4/5  Site EL ZOBIUM');
  startBackground('site', 'npm', ['run', 'dev:web'], env);
  say('  Première compilation : une à deux minutes…');
  if (!(await waitFor(`http://localhost:${SITE_PORT}/api/health`, 'Le site', 240)))
    fail('Le site ne répond pas.', 'Lisez recette-logs/site.log');
  ok(`Site prêt sur http://localhost:${SITE_PORT}`);

  title('5/5  Prêt');
  await printIdentities();
  say('');
  say(
    `  Ouvrez ${c.ok}http://localhost:${SITE_PORT}${c.off} (exactement « localhost »), puis « Se connecter avec Discord » : choisissez une identité fictive.`,
  );
  say('  Guide de test pas à pas : « recette.cmd » → option 2 (ou docs\\recette\\guide-interactif.html).');
  say(
    '  Le BOT n\u2019est pas lancé en démonstration (le faux Discord n\u2019a pas de passerelle) : ses commandes sont testées en mode « test » (option 4)',
  );
  say('  ou prévisualisées hors ligne (docs\\captures-zobbot). Messages que le bot publierait : http://localhost:4010/__fake/messages');
  say('  Pour tout arrêter : recette.cmd → option 6.\n');
  if (!flag('sans-navigateur')) openInBrowser(`http://localhost:${SITE_PORT}/connexion`);
}

async function printIdentities() {
  try {
    const start = await fetch(`http://localhost:${SITE_PORT}/api/auth/login`, { redirect: 'manual' });
    const target = start.headers.get('location');
    if (!target) return;
    const html = await (await fetch(target)).text();
    const rows = [...html.matchAll(/id="as-([a-z0-9]+)"[^>]*>Continuer en tant que ([^<]+)</g)];
    say('  Identités fictives disponibles à la connexion :');
    for (const [, key, name] of rows) say(`    - ${name.padEnd(12)} (${key})`);
  } catch {
    /* affichage facultatif */
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Mode test (vrai serveur Discord de TEST)
function parseEnvFile(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

async function test() {
  const file = path.join(ROOT, '.env.recette');
  if (!fs.existsSync(file)) {
    const example = path.join(ROOT, 'recette.env.exemple');
    if (fs.existsSync(example)) {
      fs.copyFileSync(example, file);
      say(`\n  Le fichier ${file} vient d\u2019être créé (modèle sans aucune vraie valeur).`);
      say('  Ouvrez-le avec le Bloc-notes, renseignez les valeurs de votre serveur Discord de TEST, enregistrez, puis relancez.');
      say('  Guide : docs\\RECETTE-SERVEUR-DISCORD-TEST.md. Ne collez jamais ces valeurs dans un chat.\n');
      process.exit(0);
    }
    fail(
      'Le fichier .env.recette est introuvable.',
      'Copiez recette.env.exemple en .env.recette, renseignez-le (voir docs\\RECETTE-SERVEUR-DISCORD-TEST.md) puis relancez.',
    );
  }
  const e = parseEnvFile(file);
  const required = [
    'DISCORD_CLIENT_ID',
    'DISCORD_CLIENT_SECRET',
    'DISCORD_BOT_TOKEN',
    'DISCORD_GUILD_ID',
    'ADMIN_DISCORD_USER_IDS',
    'SESSION_SECRET',
  ];
  const placeholder = /^(|change-me|changeme|\.\.\.|xxx|your[-_].*)$/i;
  const missing = required.filter((k) => !e[k] || placeholder.test(e[k]));
  if (missing.length)
    fail(
      `Variables absentes ou non renseignées dans .env.recette : ${missing.join(', ')}`,
      'Complétez-les avec le Bloc-notes (jamais dans le chat).',
    );
  if (!/^\d{17,20}$/.test(e.DISCORD_GUILD_ID)) fail('DISCORD_GUILD_ID doit être un identifiant numérique de 17 à 20 chiffres.');

  title('Garde-fous : le serveur principal ne doit JAMAIS être touché');
  const mainFile = path.join(ROOT, '.env');
  if (fs.existsSync(mainFile)) {
    const main = parseEnvFile(mainFile);
    if (main.DISCORD_GUILD_ID && main.DISCORD_GUILD_ID === e.DISCORD_GUILD_ID)
      fail(
        'Le serveur Discord de .env.recette est LE MÊME que celui de votre .env (serveur principal).',
        'Créez un serveur Discord de test distinct et utilisez son identifiant.',
      );
    if (main.DISCORD_BOT_TOKEN && main.DISCORD_BOT_TOKEN === e.DISCORD_BOT_TOKEN && !flag('autoriser-meme-bot'))
      fail(
        'Le jeton du bot de .env.recette est celui de votre .env (bot principal).',
        'Créez une SECONDE application Discord « bot de test » invitée seulement sur le serveur de test (recommandé).',
      );
    ok('Serveur et bot différents de ceux de votre .env');
  } else
    warn(
      'Aucun .env trouvé : impossible de comparer avec le serveur principal ; vérifiez vous-même que l\u2019identifiant est celui du serveur de TEST.',
    );
  const dbUrl = e.DATABASE_URL ?? DEFAULT_DB_URL;
  checkDbUrl(dbUrl);
  const tail = e.DISCORD_GUILD_ID.slice(-4);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (
    await rl.question(
      `  Le serveur de TEST se termine par « ${tail} ». Tapez ces 4 chiffres pour confirmer que c\u2019est bien le serveur de test : `,
    )
  ).trim();
  rl.close();
  if (answer !== tail) fail('Confirmation incorrecte : rien n\u2019a été démarré.');

  checkPrerequisites({ needDocker: !flag('sans-docker') });
  await checkPorts([[SITE_PORT, 'site']]);
  title('Base de test');
  const baseEnv = await prepareDatabase(dbUrl, !flag('sans-docker'), { reset: flag('reinitialiser') });
  const env = {
    ...baseEnv,
    ...e,
    DATABASE_URL: dbUrl,
    NODE_ENV: 'development',
    DISCORD_REDIRECT_URI: e.DISCORD_REDIRECT_URI || `http://localhost:${SITE_PORT}/api/auth/callback`,
    LLM_ENABLED: e.LLM_ENABLED || 'off',
  };
  delete env.DISCORD_API_BASE_URL;
  delete env.DISCORD_AUTHORIZE_URL;
  title('Encyclopédie (contenu du jeu, aucune donnée de membre)');
  run('npm', ['run', '--silent', 'wiki:import'], { env, quiet: true });
  title('Diagnostic');
  run('npm', ['run', '--silent', 'doctor', '--', '--sans-site'], { env });
  title('Lancement');
  startBackground('site', 'npm', ['run', 'dev:web'], env);
  startBackground('bot', 'npm', ['run', 'dev:bot'], env);
  say('  Première compilation : une à deux minutes…');
  if (!(await waitFor(`http://localhost:${SITE_PORT}/api/health`, 'Le site', 240)))
    fail('Le site ne répond pas.', 'Lisez recette-logs/site.log');
  ok(`Site prêt sur http://localhost:${SITE_PORT} (serveur Discord de TEST …${tail})`);
  say('  Bot : voir recette-logs/bot.log (« connecté » attendu). Suite : docs\\RECETTE-SERVEUR-DISCORD-TEST.md.\n');
  if (!flag('sans-navigateur')) openInBrowser(`http://localhost:${SITE_PORT}/connexion`);
}

// ---------------------------------------------------------------------------------------------------------------------
function stop() {
  title('Arrêt');
  const pids = readPids();
  const names = Object.keys(pids);
  if (names.length === 0) say('  Aucun processus de recette mémorisé.');
  for (const name of names) {
    killTree(pids[name]);
    ok(`${name} arrêté (PID ${pids[name]})`);
  }
  if (names.length) fs.writeFileSync(PIDS, '{}');
  say(
    `  La base de recette reste disponible. Pour l'arrêter : docker compose -f ${COMPOSE} stop   (sans « down -v » : les données restent).`,
  );
}

async function verifier() {
  checkPrerequisites({ needDocker: true });
  title('Ports');
  for (const [port, what] of [
    [SITE_PORT, 'site'],
    [FAKE_PORT, 'faux Discord'],
    [DB_PORT, 'base de recette'],
  ])
    say(`  ${(await portFree(port)) ? `${c.ok}libre${c.off}  ` : `${c.warn}occupé${c.off}`}  ${port}  (${what})`);
  title('Docker');
  say(
    has('docker') && run('docker', ['info'], { quiet: true }).status === 0
      ? '  Docker répond'
      : '  Docker absent ou arrêté (utilisable avec --sans-docker si vous avez déjà PostgreSQL)',
  );
  title('Fichiers');
  for (const f of ['docs/bibliotheque-graphique-13-7/index.html', 'docs/recette/guide-interactif.html', '.env.recette'])
    say(
      `  ${fs.existsSync(path.join(ROOT, f)) ? 'présent ' : 'absent  '} ${f}${f === '.env.recette' ? '  (nécessaire seulement au mode test)' : ''}`,
    );
}

/** Diagnostic / envoi de test / nettoyage sur le serveur de TEST (fichier d'environnement de recette) : voir scripts/recette-discord.ts. */
function discordTools(sub, extra) {
  const file = path.join(ROOT, '.env.recette');
  if (!fs.existsSync(file)) fail('Le fichier .env.recette est introuvable.', 'Lancez d\u2019abord l\u2019option 4 du menu : elle le crée.');
  const e = parseEnvFile(file);
  if (!e.DISCORD_BOT_TOKEN || !e.DISCORD_GUILD_ID) fail('DISCORD_BOT_TOKEN et DISCORD_GUILD_ID doivent être renseignés dans .env.recette.');
  const env = {
    ...process.env,
    ...e,
    DATABASE_URL: e.DATABASE_URL ?? DEFAULT_DB_URL,
    NODE_ENV: 'development',
    ...(sub === 'envoyer-test' ? { RECETTE_AUTORISE_ENVOI: 'OUI' } : {}),
  };
  const r = run('npx', ['tsx', 'scripts/recette-discord.ts', sub, ...extra], { env });
  process.exitCode = r.status;
}

function openFile(rel, what) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) fail(`${what} introuvable (${rel}).`, 'Mettez à jour le projet (git pull).');
  openInBrowser(file);
  say(`${what} ouvert dans votre navigateur : ${file}`);
}

switch (command) {
  case 'demo':
    await demo();
    break;
  case 'test':
    await test();
    break;
  case 'stop':
    stop();
    break;
  case 'verifier':
    await verifier();
    break;
  case 'discord':
    discordTools(args[1] ?? 'diagnostic', args.slice(2));
    break;
  case 'bibliotheque':
    openFile('docs/bibliotheque-graphique-13-7/index.html', 'Bibliothèque graphique');
    break;
  case 'guide':
    openFile('docs/recette/guide-interactif.html', 'Guide de test interactif');
    break;
  default:
    say(
      'Usage : node scripts/recette.mjs <demo|test|stop|verifier|bibliotheque|guide|discord diagnostic|discord envoyer-test <salon> --envoyer|discord nettoyer> [--sans-docker --db-url=…] [--sans-navigateur]',
    );
}
