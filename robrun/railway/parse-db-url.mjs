#!/usr/bin/env node
// Lit DATABASE_URL (variable d'environnement) et affiche des affectations shell « export PG…='…' » pour `eval`.
// Utilisé par migrate.sh : le propriétaire de la base n'existe QUE dans le service de migration.
// Ne journalise jamais le mot de passe (la sortie est destinée à `eval`, pas aux journaux).
const raw = process.env.DATABASE_URL ?? '';
let u;
try {
  u = new URL(raw);
} catch {
  process.stderr.write('DATABASE_URL absente ou invalide.\n');
  process.exit(2);
}
if (!/^postgres(ql)?:$/.test(u.protocol) || !u.hostname || !u.username) {
  process.stderr.write('DATABASE_URL doit être de la forme postgresql://utilisateur:motdepasse@hôte:port/base.\n');
  process.exit(2);
}
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const db = decodeURIComponent(u.pathname.replace(/^\//, ''));
if (!db) {
  process.stderr.write('DATABASE_URL ne contient pas le nom de la base.\n');
  process.exit(2);
}
const out = {
  PGHOST: u.hostname,
  PGPORT: u.port || '5432',
  PGUSER: decodeURIComponent(u.username),
  PGPASSWORD: decodeURIComponent(u.password),
  PGDATABASE: db,
};
process.stdout.write(
  Object.entries(out)
    .map(([k, v]) => `export ${k}=${q(v)}`)
    .join('\n') + '\n',
);
