import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Déploiement Railway (dossier robrun/railway) : contrôles STATIQUES et scripts exécutés sans base ni réseau.
const root = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');
const json = (p: string) =>
  JSON.parse(read(p)) as {
    build: { builder: string; dockerfilePath: string };
    deploy: { healthcheckPath?: string; restartPolicyType: string };
  };

/** Découpe un Dockerfile en étapes (`FROM … AS nom`) et renvoie les lignes COPY/RUN de chacune. */
function stages(dockerfile: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current = '';
  for (const raw of dockerfile.split('\n')) {
    const line = raw.trim();
    const from = /^FROM\s+\S+\s+AS\s+(\w+)/i.exec(line);
    if (from?.[1]) {
      current = from[1];
      out.set(current, []);
    } else if (current && /^(COPY|RUN)\s/.test(line)) out.get(current)?.push(line);
  }
  return out;
}

describe('Railway — configuration de déploiement', () => {
  for (const svc of ['web', 'bot', 'migrate'] as const) {
    it(`${svc} : Dockerfile existant, builder DOCKERFILE`, () => {
      const cfg = json(`railway/${svc}.json`);
      expect(cfg.build.builder).toBe('DOCKERFILE');
      expect(cfg.build.dockerfilePath).toBe(`railway/${svc}.Dockerfile`);
      expect(existsSync(path.join(root, cfg.build.dockerfilePath))).toBe(true);
    });
  }

  it('web : contrôle de santé public /api/health, redémarrage sur échec ; bot : aucun port ni contrôle HTTP ; migrate : jamais relancé', () => {
    expect(json('railway/web.json').deploy).toMatchObject({ healthcheckPath: '/api/health', restartPolicyType: 'ON_FAILURE' });
    expect(json('railway/bot.json').deploy.healthcheckPath).toBeUndefined();
    expect(json('railway/migrate.json').deploy.restartPolicyType).toBe('NEVER');
  });

  it('web : le port est dynamique (aucun PORT figé dans l’image, écoute sur toutes les interfaces)', () => {
    const d = read('railway/web.Dockerfile');
    expect(d).not.toMatch(/^\s*ENV\b[^\n]*\bPORT=/m);
    expect(d).toMatch(/HOSTNAME=0\.0\.0\.0/);
    expect(d).toMatch(/^USER node$/m);
  });

  it('web et bot ne contiennent ni le script de migration, ni les scripts du rôle, ni le client psql (identifiants du propriétaire)', () => {
    for (const f of ['railway/web.Dockerfile', 'railway/bot.Dockerfile', 'railway/web.json', 'railway/bot.json']) {
      const c = read(f);
      expect(c, f).not.toMatch(/migrate\.sh|postgres-init|postgresql-client|PGPASSWORD|POSTGRES_PASSWORD/);
    }
    const m = read('railway/migrate.Dockerfile');
    expect(m).toMatch(/postgresql-client/);
    expect(m).toMatch(/^USER node$/m);
    expect(m).not.toMatch(/npm run build/); // le service de migration ne construit pas le site
  });

  it('les étapes deps/build/web/bot des Dockerfiles Railway restent synchronisées avec le Dockerfile principal (Compose / VPS)', () => {
    const main = stages(read('Dockerfile'));
    const web = stages(read('railway/web.Dockerfile'));
    const bot = stages(read('railway/bot.Dockerfile'));
    for (const stage of ['deps', 'build'] as const) {
      expect(web.get(stage), `web/${stage}`).toEqual(main.get(stage));
    }
    expect(bot.get('deps')).toEqual(main.get('deps'));
    expect(bot.get('bot')).toEqual(main.get('bot'));
    expect(web.get('web')).toEqual(main.get('web'));
    expect(stages(read('railway/migrate.Dockerfile')).get('deps')).toEqual(main.get('deps'));
  });
});

describe('Railway — parse-db-url.mjs', () => {
  const run = (url: string | undefined) =>
    spawnSync('node', ['railway/parse-db-url.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, DATABASE_URL: url } });
  const shellValue = (url: string, name: string) =>
    execFileSync('sh', ['-c', `eval "$(node railway/parse-db-url.mjs)"; printf %s "$${name}"`], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: url },
    });

  it('extrait hôte, port, utilisateur, mot de passe et base ; décode les caractères spéciaux sans injection shell', () => {
    const url = "postgresql://own%40er:p%40ss'%24(touch%20x)w@postgres.railway.internal:5433/ma%20base";
    expect(shellValue(url, 'PGHOST')).toBe('postgres.railway.internal');
    expect(shellValue(url, 'PGPORT')).toBe('5433');
    expect(shellValue(url, 'PGUSER')).toBe('own@er');
    expect(shellValue(url, 'PGPASSWORD')).toBe("p@ss'$(touch x)w");
    expect(shellValue(url, 'PGDATABASE')).toBe('ma base');
  });

  it('port 5432 par défaut ; refuse une URL absente, invalide ou sans base', () => {
    expect(shellValue('postgresql://u:p@h/db', 'PGPORT')).toBe('5432');
    for (const bad of [undefined, 'pas une url', 'mysql://u:p@h/db', 'postgresql://u:p@h/', 'postgresql://h/db']) {
      expect(run(bad).status, String(bad)).toBe(2);
    }
  });
});

describe('Railway — migrate.sh refuse les mots de passe inadaptés avant toute action sur la base', () => {
  const run = (appPassword: string, dbUrl = 'postgresql://owner:ownerpw@127.0.0.1:1/db') =>
    spawnSync('sh', ['railway/migrate.sh'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: dbUrl, POSTGRES_APP_PASSWORD: appPassword },
    });

  it.each([
    ['trop court', 'abc123'],
    ['caractère spécial', 'abcdefghijklmnopqrstuvwx$yz01'],
    ['valeur d’exemple', 'change-me-change-me-change-me'],
  ])('%s', (_label, pw) => {
    const r = run(pw);
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/POSTGRES_APP_PASSWORD/);
  });

  it('refuse le mot de passe du propriétaire réutilisé pour le rôle restreint', () => {
    const same = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const r = run(same, `postgresql://owner:${same}@127.0.0.1:1/db`);
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/propriétaire/);
  });

  it('exige DATABASE_URL et POSTGRES_APP_PASSWORD', () => {
    const r = spawnSync('sh', ['railway/migrate.sh'], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/DATABASE_URL/);
  });
});

describe('Railway — transfert-donnees.mjs (gardes, sans connexion)', () => {
  const run = (env: Record<string, string>) =>
    spawnSync('node', ['railway/transfert-donnees.mjs', '--simulation'], {
      cwd: root,
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', ...env },
    });

  it('exige les deux URL', () => {
    expect(run({}).status).toBe(1);
    expect(run({ SOURCE_DATABASE_URL: 'postgresql://u:p@h/db' }).stderr).toMatch(/TARGET_DATABASE_URL/);
  });

  it('refuse une source identique à la cible', () => {
    const r = run({ SOURCE_DATABASE_URL: 'postgresql://u:p@h:5432/db', TARGET_DATABASE_URL: 'postgresql://x:y@h:5432/db' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/même base/);
  });

  it('n’affiche jamais les mots de passe', () => {
    const r = run({
      SOURCE_DATABASE_URL: 'postgresql://u:secretSource@127.0.0.1:1/a',
      TARGET_DATABASE_URL: 'postgresql://x:secretTarget@127.0.0.1:1/b',
    });
    expect(r.stdout + r.stderr).not.toMatch(/secretSource|secretTarget/);
  });
});
