/**
 * OUTIL DE TEST UNIQUEMENT — faux serveur Discord HTTP (OAuth2 + API REST) pour des tests de bout en bout locaux
 * en mode développement. Il ne prouve rien sur le comportement avec les vrais identifiants Discord.
 * Usage : DATABASE_URL=... npx tsx test-support/fake-discord-server.ts   (port 4010)
 */
import http from 'node:http';
import { DiscordClient, ROBRUN_VERSION, reconcileGuild, recordHeartbeat, recordSyncResult } from '@robrun/core';
import { getPrisma } from '@robrun/db';
import { FakeDiscord, GUILD_ID, OWNER_ID } from './fake-discord';

export const PORT = Number(process.env.FAKE_DISCORD_PORT ?? 4010);
const fake = new FakeDiscord();

const ROLES = {
  admin: ['710000000000000001', 'Chef de bande', 0xd92b3d],
  membre: ['710000000000000002', 'Équipier', 0x3fcf8e],
  auditeur: ['710000000000000003', 'Comptable', 0xe6b53f],
  lieutenant: ['710000000000000004', 'Lieutenant', 0x5865f2],
} as const;
for (const [id, name, color] of Object.values(ROLES)) {
  fake.addRole(id, name, 1);
  fake.roles.get(id)!.color = color;
}
const USERS: Record<string, { id: string; username: string; global_name: string; roles: string[] }> = {
  proprio: { id: OWNER_ID, username: 'le_patron', global_name: 'Le Patron', roles: [] },
  admin: { id: '820000000000000001', username: 'vipere', global_name: 'Vipère', roles: [ROLES.admin[0]] },
  membre: { id: '820000000000000002', username: 'ombre', global_name: 'Ombre', roles: [ROLES.membre[0], ROLES.auditeur[0]] },
  lieutenant: { id: '820000000000000005', username: 'faucon', global_name: 'Faucon', roles: [ROLES.lieutenant[0]] },
  sansrole: { id: '820000000000000003', username: 'curieux', global_name: 'Curieux', roles: [] },
  exterieur: { id: '820000000000000004', username: 'passant', global_name: 'Passant', roles: [] },
};
for (const [key, u] of Object.entries(USERS)) if (key !== 'exterieur') fake.addMember({ ...u, joined_at: '2026-01-15T10:00:00.000Z' });
// Membres supplémentaires (jamais connectés au site) pour éprouver recherche, filtres et pagination.
const ROLE_POOL = [[], [ROLES.membre[0]], [ROLES.membre[0], ROLES.auditeur[0]], [ROLES.auditeur[0]]];
for (let i = 1; i <= 34; i++) {
  const n = String(i).padStart(2, '0');
  fake.addMember({
    id: `83000000000000${n.padStart(4, '0')}`,
    username: `recrue${n}`,
    global_name: i % 3 === 0 ? `Recrue ${n}` : null,
    roles: ROLE_POOL[i % ROLE_POOL.length],
    joined_at: new Date(Date.now() - i * 3 * 86_400_000).toISOString(),
  });
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (url.pathname === '/oauth2/authorize') {
    const redirect = url.searchParams.get('redirect_uri') ?? '';
    const state = url.searchParams.get('state') ?? '';
    const links = Object.entries(USERS).map(([key, u]) => {
      const code = fake.issueCode(u.id);
      return `<li><a id="as-${key}" href="${redirect}?code=${code}&state=${encodeURIComponent(state)}">Continuer en tant que ${u.global_name}</a></li>`;
    });
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(
      `<!doctype html><title>Faux Discord (test)</title><body style="font-family:sans-serif"><h1>Faux Discord — TEST UNIQUEMENT</h1><ul>${links.join('')}</ul>`,
    );
    return;
  }
  if (url.pathname === '/__state') {
    res.end(JSON.stringify({ calls: fake.calls.length }));
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks).toString() : undefined;
  const response = await fake.fetch(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body,
  });
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const server = http.createServer((req, res) => {
  void handle(req, res);
});

async function init(): Promise<void> {
  // Remplit la base comme le ferait le bot (réconciliation via HTTP réel), puis accorde des permissions de départ.
  const prisma = getPrisma();
  const client = new DiscordClient({ apiBase: `http://localhost:${PORT}/api/v10`, botToken: 'bot-test-token-0123456789-0123456789' });
  await reconcileGuild({ prisma, client, guildId: GUILD_ID });
  const grant = (roleId: string, ...perms: string[]) =>
    prisma.rolePermission.createMany({ data: perms.map((permission) => ({ roleId, permission })), skipDuplicates: true });
  await grant(ROLES.admin[0], 'dashboard.view', 'profile.view', 'admin.access', 'permissions.manage', 'audit.view');
  await grant(ROLES.membre[0], 'dashboard.view', 'profile.view', 'profile.update', 'members.view', 'announcements.view');
  // Rôle de démonstration des fonctions de la phase 2 (outil de test uniquement ; le produit n'accorde rien d'office).
  await grant(
    ROLES.lieutenant[0],
    'dashboard.view',
    'profile.view',
    'profile.update',
    'admin.access',
    'audit.view',
    'members.view',
    'members.details.view',
    'announcements.view',
    'announcements.create',
    'announcements.update',
    'announcements.archive',
    'settings.view',
    'settings.manage',
    'bot.status.view',
  );
  if (process.env.E2E_SEED_HEARTBEAT === '1') {
    // Simule le signal de vie du bot (le vrai bot ne tourne pas dans cet essai).
    await recordHeartbeat(prisma, { version: ROBRUN_VERSION, startedAt: new Date(Date.now() - 5_400_000), gatewayConnected: true });
    await recordSyncResult(prisma, { ok: true });
  }
  await grant(ROLES.auditeur[0], 'audit.view');
  process.stdout.write(`Faux Discord prêt sur http://localhost:${PORT}\n`);
}

server.listen(PORT, () => {
  void init();
});
