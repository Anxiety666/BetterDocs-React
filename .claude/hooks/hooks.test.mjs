// Tests réels des hooks : lancés comme Claude Code les lance (JSON sur stdin, code de sortie). `node --test .claude/hooks`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, '../..');
const MIG = 'robrun/packages/db/prisma/migrations';
const OLD = `${MIG}/20261211090000_phase5_treasury/migration.sql`;

function run(script, payload, raw) {
  return spawnSync(process.execPath, [resolve(here, script)], {
    input: raw ?? JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
  });
}
const pre = (tool_name, tool_input) => run('protect-files.mjs', { tool_name, tool_input });
const blocked = (r) => assert.equal(r.status, 2, `attendu: bloqué, obtenu ${r.status} ${r.stderr}`);
const allowed = (r) => assert.equal(r.status, 0, `attendu: autorisé, obtenu ${r.status} ${r.stderr}`);

test('secrets : .env réels bloqués (Linux, Windows, casse, chemins relatifs)', () => {
  for (const p of [
    `${project}/robrun/.env`,
    `${project}/robrun/.env.production`,
    `${project}/.env.local`,
    'robrun/.ENV',
    'a/b/server.pem',
    'C:\\Users\\x\\ROB\\robrun\\.env',
    'robrun\\..\\robrun\\.env',
    `${project}/robrun/./docker/../.env`,
    'deploy/credentials.json',
    'x/id_rsa',
    'cfg/secrets.json',
  ]) {
    blocked(pre('Write', { file_path: p, content: 'x' }));
  }
});
test('.env.example reste modifiable', () => {
  allowed(pre('Edit', { file_path: `${project}/robrun/.env.example`, old_string: 'a', new_string: 'b' }));
  allowed(pre('Write', { file_path: 'C:\\p\\robrun\\.env.example', content: '' }));
});
test('migrations : existante bloquée (y compris fichier ajouté dans son dossier), nouvelle autorisée', () => {
  blocked(pre('Edit', { file_path: `${project}/${OLD}`, old_string: 'a', new_string: 'b' }));
  blocked(pre('Write', { file_path: `${project}/${MIG}/20261211090000_phase5_treasury/extra.sql`, content: '' }));
  blocked(pre('Write', { file_path: `${MIG}/migration_lock.toml`, content: '' }));
  blocked(pre('Write', { file_path: `C:\\p\\${MIG.replace(/\//g, '\\')}\\20261211090000_phase5_treasury\\migration.sql`, content: '' }));
  allowed(pre('Write', { file_path: `${project}/${MIG}/29990101000000_nouvelle/migration.sql`, content: 'SELECT 1;' }));
});
test('skills externes protégés, skills maison libres', () => {
  blocked(pre('Edit', { file_path: `${project}/.claude/skills/unslop/SKILL.md`, old_string: 'a', new_string: 'b' }));
  blocked(pre('Write', { file_path: `${project}/.claude/skills/claude-automation-recommender/UPSTREAM.md`, content: '' }));
  blocked(pre('Write', { file_path: '.claude\\skills\\UNSLOP\\x.md', content: '' }));
  allowed(pre('Write', { file_path: `${project}/.claude/skills/rob-run-check/SKILL.md`, content: '' }));
});
test('package-lock.json et code ordinaire autorisés', () => {
  allowed(pre('Write', { file_path: `${project}/robrun/package-lock.json`, content: '{}' }));
  allowed(pre('Edit', { file_path: `${project}/robrun/packages/core/src/index.ts`, old_string: 'a', new_string: 'b' }));
});
test('modifications multiples (MultiEdit / edits[]) : un chemin protégé suffit à bloquer', () => {
  blocked(
    pre('MultiEdit', {
      file_path: `${project}/robrun/ok.ts`,
      edits: [{ file_path: `${project}/robrun/.env`, old_string: 'a', new_string: 'b' }],
    }),
  );
  blocked(pre('NotebookEdit', { notebook_path: `${project}/robrun/.env` }));
});
test('Bash : contournements courants bloqués', () => {
  for (const c of [
    'sed -i s/a/b/ robrun/.env',
    'echo X >> robrun/.env',
    'cp /tmp/x robrun/.env',
    'mv robrun/.env /tmp/',
    'rm robrun/.env',
    `sed -i 's/a/b/' ${OLD}`,
    `rm -f ${OLD}`,
    `git checkout -- ${OLD}`,
    'tee robrun/.env.local < x',
    'echo hi > .claude/skills/unslop/SKILL.md',
    'cd robrun && printf x > .env',
    `python3 -c "open('robrun/.env','w').write('x')"`,
    `node -e "require('fs').writeFileSync('robrun/.env','x')"`,
    'echo a > robrun\\.env',
  ]) {
    blocked(pre('Bash', { command: c }));
  }
});
test('Bash : usages légitimes autorisés', () => {
  for (const c of [
    'npm test',
    'cat robrun/.env.example',
    'cp robrun/.env.example /tmp/e',
    'echo x >> robrun/.env.example',
    'git status',
    'ls robrun/packages/db/prisma/migrations',
    `mkdir -p ${MIG}/29990101000000_nouvelle && echo 'SELECT 1;' > ${MIG}/29990101000000_nouvelle/migration.sql`,
    'npm install --package-lock-only',
    'grep -rn secrets robrun/docs > /tmp/out.txt',
  ]) {
    allowed(pre('Bash', { command: c }));
  }
});
test('échec fermé : JSON illisible => bloqué', () => blocked(run('protect-files.mjs', null, 'pas du json')));
test("LIMITE documentée : un chemin construit dynamiquement n'est pas détecté par le hook", () => {
  allowed(pre('Bash', { command: 'p=robrun/.e; printf x > "${p}nv"' })); // ce n'est PAS une frontière de sécurité
});

test('Prettier : cibles (sélection des fichiers)', async () => {
  const { formatTarget } = await import('./format-prettier.mjs');
  const d = '/proj';
  assert.equal(formatTarget('/proj/robrun/apps/web/src/a.ts', d), 'apps/web/src/a.ts');
  assert.equal(formatTarget('/proj\\robrun\\packages\\core\\src\\b.tsx', d), 'packages/core/src/b.tsx');
  for (const p of [
    '/proj/robrun/packages/db/prisma/migrations/1_x/migration.sql',
    '/proj/robrun/node_modules/x/i.js',
    '/proj/robrun/apps/web/.next/a.js',
    '/proj/robrun/tsconfig.tsbuildinfo',
    '/proj/robrun/apps/web/next-env.d.ts',
    '/proj/robrun/.env.json',
    '/proj/.claude/skills/unslop/x.json',
    '/proj/robrun/package-lock.json',
    '/proj/robrun/README.md',
    '/autre/robrun/a.ts',
    '/proj/ancien-site/a.js',
  ])
    assert.equal(formatTarget(p, d), null, p);
});
test('Prettier : formate réellement un fichier et sort toujours 0', async () => {
  const { writeFileSync, readFileSync, unlinkSync } = await import('node:fs');
  const f = `${project}/robrun/packages/core/src/__hook_test.ts`;
  writeFileSync(f, 'const   a = {b:1}\n');
  try {
    allowed(run('format-prettier.mjs', { tool_name: 'Write', tool_input: { file_path: f } }));
    assert.equal(readFileSync(f, 'utf8'), 'const a = { b: 1 };\n');
  } finally {
    unlinkSync(f);
  }
  allowed(run('format-prettier.mjs', null, 'pas du json'));
});
