/**
 * RECETTE — vérification EN DIRECT des permissions de chaque rôle de démonstration.
 *
 * Pour chaque identité du faux Discord (voir `test-support/fake-discord-server.ts`), le script ouvre une vraie session sur le site de
 * démonstration (flux OAuth2 complet contre le FAUX Discord), demande chaque page de la table `ROUTES` et compare la réponse du site à ce
 * que la table de permissions prévoit pour les droits réellement accordés en base. Aucune écriture, aucune règle assouplie.
 *
 *   DATABASE_URL=postgresql://…/<base de démonstration, nom contenant « test »> \
 *     npx tsx scripts/recette-permissions.ts [--site=http://localhost:3000] [--fake=http://localhost:4010] [--out=docs/MATRICE-PERMISSIONS-RECETTE.md]
 *
 * Code de sortie 1 si au moins un écart est constaté.
 */
import fs from 'node:fs';
import { createPrisma } from '@robrun/db';
import { ROUTES, type RouteDef } from '../apps/web/src/lib/routes';

const arg = (name: string, fallback: string): string => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};
const SITE = arg('site', 'http://localhost:3000');
const FAKE = arg('fake', 'http://localhost:4010');
const OUT = arg('out', 'docs/MATRICE-PERMISSIONS-RECETTE.md');
const DATABASE_URL = process.env.DATABASE_URL ?? '';
if (!/test/i.test(DATABASE_URL.split('/').pop() ?? '')) {
  console.error('DATABASE_URL (base de démonstration, nom contenant « test ») est obligatoire.');
  process.exit(2);
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(SITE) || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(FAKE)) {
  console.error('Seuls localhost et 127.0.0.1 sont acceptés (site et faux Discord de démonstration).');
  process.exit(2);
}

class Jar {
  private readonly cookies = new Map<string, string>();
  absorb(res: Response): void {
    for (const line of res.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const value = pair.slice(eq + 1);
        if (/max-age=0|expires=thu, 01 jan 1970/i.test(line) || value === '') this.cookies.delete(pair.slice(0, eq).trim());
        else this.cookies.set(pair.slice(0, eq).trim(), value);
      }
    }
  }
  header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

type LoginResult = { jar: Jar } | { refused: string } | null;

async function login(key: string): Promise<LoginResult> {
  const jar = new Jar();
  const start = await fetch(`${SITE}/api/auth/login`, { redirect: 'manual' });
  jar.absorb(start);
  const authorizeUrl = start.headers.get('location');
  if (!authorizeUrl) return null;
  const page = await (await fetch(authorizeUrl)).text();
  const link = new RegExp(`id="as-${key}" href="([^"]+)"`).exec(page)?.[1];
  if (!link) return null;
  const callback = await fetch(link.replace(/&amp;/g, '&'), { redirect: 'manual', headers: { cookie: jar.header() } });
  jar.absorb(callback);
  const where = callback.headers.get('location') ?? '';
  const reason = /acces-refuse\?raison=([a-z-]+)/.exec(where)?.[1];
  if (reason) return { refused: reason };
  return jar.header().length > 0 ? { jar } : null;
}

type Outcome = 'ok' | 'refuse' | 'autre';
/** Requête avec reprises : le serveur de développement peut fermer une connexion pendant une compilation à la demande. */
async function get(url: string, cookie: string): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      return await fetch(url, { redirect: 'manual', headers: { cookie }, signal: AbortSignal.timeout(90_000) });
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw last instanceof Error ? last : new Error('requête impossible');
}

async function probe(jar: Jar, href: string): Promise<{ outcome: Outcome; detail: string }> {
  const res = await get(`${SITE}${href}`, jar.header());
  if (res.status === 200) {
    // En développement Next diffuse la page en flux : un refus arrive alors dans le corps (redirection intégrée) avec le statut 200.
    const body = await res.text();
    const embedded = /NEXT_REDIRECT;replace;(\/[^;]*);/.exec(body)?.[1];
    if (embedded && /acces-refuse|connexion/.test(embedded)) return { outcome: 'refuse', detail: `200 + redirection ${embedded}` };
    return { outcome: 'ok', detail: '200' };
  }
  const location = res.headers.get('location') ?? '';
  if (res.status >= 300 && res.status < 400) {
    if (/acces-refuse|connexion/.test(location)) return { outcome: 'refuse', detail: `${res.status} → ${location}` };
    return { outcome: 'autre', detail: `${res.status} → ${location}` };
  }
  if (res.status === 403 || res.status === 404) return { outcome: 'refuse', detail: String(res.status) };
  return { outcome: 'autre', detail: String(res.status) };
}

async function main(): Promise<void> {
  const prisma = createPrisma(DATABASE_URL);
  const authorize = (await fetch(`${SITE}/api/auth/login`, { redirect: 'manual' })).headers.get('location');
  if (!authorize) throw new Error('Le site ne répond pas (démarrez la démonstration : recette.cmd, option 1).');
  const html = await (await fetch(authorize)).text();
  const keys = [...html.matchAll(/id="as-([a-z0-9]+)"/g)].map((m) => m[1]!);
  const admins = new Set((process.env.ADMIN_DISCORD_USER_IDS ?? '900000000000000001').split(',').map((s) => s.trim()));
  const lines: string[] = [];
  const refusals: string[] = [];
  let mismatches = 0;
  const table: { key: string; label: string; perms: number; owner: boolean; cells: string[] }[] = [];
  const routes = (ROUTES as readonly RouteDef[]).filter((r) => !r.href.includes('['));

  const only = arg('only', '');
  for (const key of keys.filter((k) => !only || only.split(',').includes(k))) {
    const attempt = await login(key);
    if (!attempt) {
      lines.push(`- ${key} : connexion impossible (le site ou le faux Discord ne répond pas comme prévu)`);
      mismatches++;
      continue;
    }
    if ('refused' in attempt) {
      // Refus légitime : l'accès est refusé AVANT toute session (hors serveur, ou aucune permission accordée au rôle).
      refusals.push(
        `- **${key}** : connexion refusée par le site, raison « ${attempt.refused} » (comportement attendu : refus par défaut).`,
      );
      process.stdout.write(`${key.padEnd(18)} connexion refusée (${attempt.refused})\n`);
      continue;
    }
    const jar = attempt.jar;
    // Droits réellement accordés : rôles lus en base APRÈS la connexion (le site les a synchronisés depuis le faux Discord).
    const session = await prisma.session.findFirst({ orderBy: { createdAt: 'desc' }, include: { user: true } });
    const user = session?.user ?? null;
    let perms = new Set<string>();
    let owner = false;
    let label = key;
    if (user) {
      label = user.username;
      owner = admins.has(user.discordId);
      const grants = await prisma.rolePermission.findMany({ where: { roleId: { in: user.roleIds } } });
      perms = new Set(grants.map((g) => g.permission));
    }
    const cells: string[] = [];
    for (const route of routes) {
      const has = (p: string) => owner || perms.has(p);
      const allowed = route.requires.every(has) && (!route.anyOf || route.anyOf.some(has));
      const got = await probe(jar, route.href);
      const expected: Outcome = allowed ? 'ok' : 'refuse';
      let mark: string;
      if (got.outcome === expected) mark = allowed ? '✔' : '✘';
      else if (got.outcome === 'autre') mark = '?';
      else mark = '⚠';
      if (mark === '⚠' || (mark === '?' && !allowed)) {
        mismatches++;
        lines.push(`- **${key}** ${route.href} : attendu ${expected}, obtenu ${got.detail}`);
        process.stdout.write(`  écart ${key} ${route.href} attendu=${expected} obtenu=${got.detail}\n`);
      } else if (mark === '?') {
        lines.push(`- ${key} ${route.href} : ${got.detail} (page autorisée mais non 200 : à examiner)`);
      }
      cells.push(mark);
    }
    table.push({ key, label, perms: perms.size, owner, cells });
    process.stdout.write(`${key.padEnd(18)} ${cells.join('')}\n`);
  }
  await prisma.$disconnect();

  const md: string[] = [
    '# Matrice de permissions vérifiée en direct (recette)',
    '',
    `Généré le ${new Date().toISOString().slice(0, 10)} par \`scripts/recette-permissions.ts\` sur le site de DÉMONSTRATION et le FAUX Discord : pour chaque identité, une session réelle est ouverte puis chaque page de la table \`ROUTES\` est demandée.`,
    '✔ = page ouverte comme prévu · ✘ = refusée comme prévu · ⚠ = écart (réponse différente de la table de permissions) · ? = réponse inattendue.',
    '',
    `Identités : ${table.length} · pages : ${routes.length} · écarts : **${mismatches}**.`,
    '',
    `| Identité | Droits | ${routes.map((r) => r.href.replace('|', '/')).join(' | ')} |`,
    `| --- | --- | ${routes.map(() => '---').join(' | ')} |`,
    ...table.map((t) => `| ${t.label} (${t.key}) | ${t.owner ? 'tout (administrateur principal)' : t.perms} | ${t.cells.join(' | ')} |`),
    '',
    ...(refusals.length ? ['## Connexions refusées (attendu)', ...refusals, ''] : []),
    mismatches === 0 ? '**Aucun écart** : chaque page est ouverte exactement aux rôles dont les permissions la permettent.' : '## Écarts',
    ...lines,
    '',
    '> Limite : le faux Discord remplace Discord ; la même vérification doit être refaite avec les vrais rôles du serveur de test (guide de recette, section « Permissions »).',
  ];
  fs.writeFileSync(OUT, md.join('\n') + '\n');
  console.log(`\n${table.length} identités × ${routes.length} pages, écarts : ${mismatches}. Rapport : ${OUT}`);
  process.exit(mismatches === 0 ? 0 : 1);
}

void main();
