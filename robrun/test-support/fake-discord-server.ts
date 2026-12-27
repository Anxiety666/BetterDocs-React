/**
 * OUTIL DE TEST UNIQUEMENT — faux serveur Discord HTTP (OAuth2 + API REST) pour des tests de bout en bout locaux
 * en mode développement. Il ne prouve rien sur le comportement avec les vrais identifiants Discord.
 * Usage : DATABASE_URL=... npx tsx test-support/fake-discord-server.ts   (port 4010)
 */
import http from 'node:http';
import {
  DiscordClient,
  PERMISSION_KEYS,
  ROBRUN_VERSION,
  FINANCE_READER_PERMISSIONS,
  defaultTemplatePermissions,
  reconcileGuild,
  createAnnouncement,
  createEvent,
  respondToEvent,
  processAnnouncementDiscordQueue,
  initializeTreasury,
  recordHeartbeat,
  recordSyncResult,
  recordTreasuryEntry,
} from '@robrun/core';
import { getPrisma } from '@robrun/db';
import { FakeDiscord, GUILD_ID, OWNER_ID } from './fake-discord';
import { seedManagerDemo } from './manager-demo-seed';

export const PORT = Number(process.env.FAKE_DISCORD_PORT ?? 4010);
const fake = new FakeDiscord();

const ROLES = {
  admin: ['710000000000000001', 'Chef de bande', 0xd92b3d],
  membre: ['710000000000000002', 'Équipier', 0x3fcf8e],
  auditeur: ['710000000000000003', 'Comptable', 0xe6b53f],
  lieutenant: ['710000000000000004', 'Lieutenant', 0x5865f2],
  // Phase 3 : hiérarchie Membre (Équipier, 1) < Capitaine (3) < Officier (4) < Fondateur (5).
  // Capitaine et Officier portent les identifiants RÉELS du clan ; aucune permission ne leur est accordée d'office :
  // le fondateur les applique depuis le panneau « Permissions » (vérification sur le serveur configuré).
  capitaine: ['1571924444367028272', 'Capitaine', 0xe67e22],
  officier: ['1571926147065847938', 'Officier', 0xf1c40f],
  // Phase 3.1 : rôle RÉEL « Recrue » (lecture seule des finances), placé entre Équipier et Capitaine ; aucune permission d'office.
  recrue: ['1571926243769581578', 'Recrue', 0x95a5a6],
  fondateur: ['710000000000000006', 'Fondateur', 0x9b59b6],
} as const;
const POSITIONS: Record<string, number> = {
  [ROLES.recrue[0]]: 2,
  [ROLES.capitaine[0]]: 3,
  [ROLES.officier[0]]: 4,
  [ROLES.fondateur[0]]: 5,
};
for (const [id, name, color] of Object.values(ROLES)) {
  fake.addRole(id, name, POSITIONS[id] ?? 1);
  fake.roles.get(id)!.color = color;
}
// Salons (publication des annonces, phase 6) : un salon public et un salon réservé aux Capitaines ; le bot y voit via une surcharge.
const V = String(1n << 10n);
const CH_ANNONCES = '810000000000000100';
const CH_ETAT_MAJOR = '810000000000000101';
fake.addChannel(CH_ANNONCES, 'annonces');
fake.addChannel(CH_ETAT_MAJOR, 'etat-major', [
  { id: GUILD_ID, type: 0, allow: '0', deny: V },
  { id: ROLES.capitaine[0], type: 0, allow: V, deny: '0' },
  { id: fake.application.id, type: 1, allow: V, deny: '0' },
]);
// Phase 8.3 : un salon réservé au rôle qui détient les historiques (Fondateur) où le bot peut publier (voir, écrire, intégrer des liens), pour les notifications financières.
fake.addChannel('810000000000000102', 'finances-clan', [
  { id: GUILD_ID, type: 0, allow: '0', deny: V },
  { id: ROLES.fondateur[0], type: 0, allow: V, deny: '0' },
  { id: fake.application.id, type: 1, allow: String((1n << 10n) | (1n << 11n) | (1n << 14n)), deny: '0' },
]);
const USERS: Record<string, { id: string; username: string; global_name: string; roles: string[] }> = {
  proprio: { id: OWNER_ID, username: 'le_patron', global_name: 'Le Patron', roles: [] },
  admin: { id: '820000000000000001', username: 'vipere', global_name: 'Vipère', roles: [ROLES.admin[0]] },
  membre: { id: '820000000000000002', username: 'ombre', global_name: 'Ombre', roles: [ROLES.membre[0], ROLES.auditeur[0]] },
  lieutenant: { id: '820000000000000005', username: 'faucon', global_name: 'Faucon', roles: [ROLES.lieutenant[0]] },
  capitaine: { id: '820000000000000006', username: 'corbeau', global_name: 'Corbeau', roles: [ROLES.capitaine[0]] },
  capitaine2: { id: '820000000000000007', username: 'milan', global_name: 'Milan', roles: [ROLES.capitaine[0]] },
  officier: { id: '820000000000000009', username: 'aquila', global_name: 'Aquila', roles: [ROLES.officier[0]] },
  recrue: { id: '820000000000000010', username: 'pousse', global_name: 'Pousse', roles: [ROLES.recrue[0]] },
  recruecapitaine: { id: '820000000000000011', username: 'hybride', global_name: 'Hybride', roles: [ROLES.recrue[0], ROLES.capitaine[0]] },
  fondateur: { id: '820000000000000008', username: 'aigle', global_name: 'Aigle', roles: [ROLES.fondateur[0]] },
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
  if (url.pathname === '/__fake/messages') {
    // Outil d'essai : messages publiés par le bot dans le FAUX serveur (jamais un vrai Discord).
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify([...fake.messages.values()]));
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

/** Dons de démonstration (outil de test) : semaine en cours, mois en cours et plus ancien, pour éprouver classement et périodes. */
async function seedContributions(prisma: ReturnType<typeof getPrisma>): Promise<void> {
  if ((await prisma.contribution.count()) > 0) return;
  const donors = ['820000000000000002', ...Array.from({ length: 12 }, (_, i) => `83000000000000${String(i + 1).padStart(4, '0')}`)];
  const day = 86_400_000;
  const now = Date.now();
  let n = 0;
  for (const [i, discordId] of donors.entries()) {
    for (let k = 0; k <= i % 4; k++) {
      const amount = String((13 - i) * 1250 + k * 400 + (i === 3 ? 7 : 0)); // i=2 et i=3 proches ; pas d'ex æquo accidentel
      const age = [0.4, 2, 9, 20, 55, 120][(i + k) % 6]!;
      await prisma.contribution.create({
        data: {
          memberDiscordId: discordId,
          amount,
          originalAmount: amount,
          contributedAt: new Date(now - age * day),
          comment: k === 0 && i % 3 === 0 ? 'Cotisation du clan' : null,
          idempotencyKey: `seed-demo-${String(++n).padStart(6, '0')}-abcdef`,
          recordedByDiscordId: '820000000000000006',
          recordedByName: 'Corbeau',
          recordedAt: new Date(now - age * day),
        },
      });
    }
  }
}

/** Dépenses de démonstration : certains joueurs rentables, un équilibré, un déficitaire (outil de test uniquement). */
async function seedExpenses(prisma: ReturnType<typeof getPrisma>): Promise<void> {
  if ((await prisma.contribution.count({ where: { kind: 'EXPENSE' } })) > 0) return;
  const day = 86_400_000;
  const now = Date.now();
  const plan: [string, number, number][] = [
    ['820000000000000002', 1000, 3], // Ombre : dépenses modestes
    ['830000000000000001', 5000, 1],
    ['830000000000000002', 9000, 2],
    ['830000000000000003', 40000, 5],
    ['830000000000000013', 7000, 0.3], // Recrue 13 : jamais de contribution (déficit, ratio 0)
  ];
  let n = 0;
  for (const [discordId, amount, age] of plan) {
    await prisma.contribution.create({
      data: {
        kind: 'EXPENSE',
        memberDiscordId: discordId,
        amount: String(amount),
        originalAmount: String(amount),
        contributedAt: new Date(now - age * day),
        comment: 'Équipement fourni par le clan',
        idempotencyKey: `seed-expense-${String(++n).padStart(6, '0')}-abcdef`,
        recordedByDiscordId: '820000000000000006',
        recordedByName: 'Corbeau',
        recordedAt: new Date(now - age * day),
      },
    });
  }
}

/** Opérations de démonstration (outil de test uniquement) : une prochaine, une réservée à un rôle, une passée. */
async function seedEvents(prisma: ReturnType<typeof getPrisma>): Promise<void> {
  if ((await prisma.clanEvent.count()) > 0) return;
  const now = new Date();
  const h = 3_600_000;
  const org = { discordId: '820000000000000008', username: 'Aigle' };
  const mk = async (title: string, objective: string, inH: number, capacity: number | null, roleIds: string[]) => {
    const r = await createEvent(
      prisma,
      org,
      {
        title,
        description: 'Rendez-vous sur le canal vocal 10 minutes avant le départ.',
        objective,
        startsAt: new Date(now.getTime() + inH * h),
        durationMinutes: 120,
        capacity,
        roleIds,
        reminderOffsets: [1440, 60],
      },
      now,
      { perms: new Set(['events.create', 'events.update']), guildId: GUILD_ID, discordChannelId: null },
    );
    if (!r.ok) throw new Error(`seed opérations: ${JSON.stringify(r)}`);
    return r.event.id;
  };
  const a = await mk('Convoi du vendredi', 'Escorter le convoi jusqu’au point de livraison', 52, 6, []);
  await mk('Réunion des capitaines', 'Préparer la prochaine saison', 120, null, [ROLES.capitaine[0]]);
  const members = [USERS.membre, USERS.capitaine, USERS.officier];
  for (const [i, m] of members.entries()) {
    if (!m) continue;
    await respondToEvent(
      prisma,
      { discordId: m.id, username: m.username, roleIds: m.roles, permissions: new Set(['events.view', 'events.respond']) },
      a,
      i === 2 ? 'MAYBE' : 'PRESENT',
      now,
      GUILD_ID,
    );
  }
}

/** Trésorerie et annonces de démonstration (E2E_SEED_DEMO=1, outil de test uniquement) : alimente les captures d'écran. */
async function seedDemo(prisma: ReturnType<typeof getPrisma>): Promise<void> {
  if ((await prisma.treasuryInitialization.count()) > 0) return;
  const day = 86_400_000;
  const now = new Date();
  const actor = { discordId: '820000000000000008', username: 'Aigle' };
  const ago = (d: number) => new Date(now.getTime() - d * day);
  const init = await initializeTreasury(prisma, {
    actor,
    amount: '2500000',
    effectiveAt: ago(75),
    note: 'Solde constaté en jeu',
    idempotencyKey: 'demo-init-0000000001',
    now,
  });
  if (!init.ok) throw new Error('seed trésorerie');
  const cats = await prisma.treasuryCategory.findMany({ where: { active: true } });
  const pick = (dir: 'IN' | 'OUT', i: number) =>
    cats.filter((c) => c.direction === dir)[i % cats.filter((c) => c.direction === dir).length]!;
  const plan: ['INCOME' | 'EXPENSE', number, number][] = [
    ['INCOME', 420000, 70],
    ['EXPENSE', 150000, 64],
    ['INCOME', 310000, 58],
    ['EXPENSE', 90000, 51],
    ['INCOME', 560000, 44],
    ['EXPENSE', 240000, 37],
    ['INCOME', 180000, 30],
    ['EXPENSE', 120000, 22],
    ['INCOME', 640000, 15],
    ['EXPENSE', 75000, 9],
    ['INCOME', 260000, 4],
    ['EXPENSE', 310000, 2],
  ];
  let n = 0;
  for (const [kind, amount, age] of plan) {
    const r = await recordTreasuryEntry(prisma, {
      actor,
      kind,
      categoryId: pick(kind === 'INCOME' ? 'IN' : 'OUT', n).id,
      input: { amount: String(amount), occurredAt: ago(age), comment: kind === 'INCOME' ? 'Vente groupée' : 'Achat matériel' },
      idempotencyKey: `demo-entry-${String(++n).padStart(10, '0')}`,
      now,
    });
    if (!r.ok) throw new Error(`seed opération ${n}`);
  }
  const ann = (
    title: string,
    content: string,
    importance: 'INFO' | 'IMPORTANT' | 'URGENT',
    pinned: boolean,
    roleIds: string[] = [],
    opts: Parameters<typeof createAnnouncement>[4] = {},
  ) =>
    createAnnouncement(
      prisma,
      { discordId: actor.discordId, username: actor.username },
      { title, content, importance, pinned, publishAt: null, expiresAt: null, roleIds },
      now,
      opts,
    );
  await prisma.announcementDiscordSettings.upsert({
    where: { id: 'announcements' },
    create: { id: 'announcements', channelId: CH_ANNONCES },
    update: { channelId: CH_ANNONCES },
  });
  const toDiscord = { discord: { publish: true as const, channelId: CH_ANNONCES, mentionRoleId: null } };
  await ann(
    'Opération de samedi : rassemblement à 20 h',
    'Tous les équipiers se retrouvent au point habituel. Apportez votre matériel et respectez les consignes des capitaines.',
    'IMPORTANT',
    true,
    [],
    toDiscord,
  );
  await ann(
    'Nouvelle règle de répartition',
    'La répartition des gains est désormais calculée sur la semaine complète, du lundi au lundi.',
    'INFO',
    false,
  );
  // Annonce ciblée envoyée (volontairement) vers le salon PUBLIC : le bot la refuse (confidentialité) -> statut « en erreur ».
  await ann(
    'Réunion des capitaines',
    'Point trimestriel réservé aux capitaines : budget, recrutement, calendrier.',
    'URGENT',
    false,
    [ROLES.capitaine[0]],
    toDiscord,
  );
  const inProcess = new DiscordClient({
    apiBase: 'http://fake.local/api/v10',
    botToken: 'bot-test-token-0123456789-0123456789',
    fetch: fake.fetch,
  });
  await processAnnouncementDiscordQueue({
    prisma,
    discord: inProcess,
    guildId: GUILD_ID,
    siteUrl: process.env.SITE_URL ?? 'http://localhost:3000',
    now: () => new Date(),
  });
}

/** DISCORD CONTROL CENTER (13.7.3) : conversations FICTIVES pour la démonstration (aucun salon réel). */
function seedDiscordCenterFake(): void {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const bot = fake.application.id;
  const CAT_QG = '820000000000001000';
  const CAT_OPS = '820000000000001001';
  const CH_GEN = '820000000000001010';
  const CH_ANN = '820000000000001011';
  const CH_FORUM = '820000000000001012';
  const CH_OPS = '820000000000001013';
  const CH_THREAD = '820000000000001014';
  const CH_QUIET = '820000000000001015';
  fake.addChannel(CAT_QG, 'QUARTIER GÉNÉRAL', [], 4);
  fake.addChannel(CAT_OPS, 'OPÉRATIONS', [], 4);
  const general = fake.addChannel(CH_GEN, 'général', []);
  general.parentId = CAT_QG;
  general.topic = 'Discussions libres du clan. Respect et bonne humeur.';
  const ann = fake.addChannel(CH_ANN, 'annonces-clan', [], 5);
  ann.parentId = CAT_QG;
  ann.topic = 'Annonces officielles (fictives).';
  const forum = fake.addChannel(CH_FORUM, 'idées-et-suggestions', [], 15);
  forum.parentId = CAT_QG;
  const ops = fake.addChannel(CH_OPS, 'briefing-opérations', []);
  ops.parentId = CAT_OPS;
  ops.topic = 'Préparation des sorties.';
  const th = fake.addChannel(CH_THREAD, 'Équipement du convoi', [], 11);
  th.parentId = CH_OPS;
  const quiet = fake.addChannel(CH_QUIET, 'salon-calme', []);
  quiet.parentId = CAT_OPS;
  fake.emojis.push(
    { id: '830000000000000001', name: 'zobium', animated: false, available: true, roles: [] },
    { id: '830000000000000002', name: 'bravo', animated: false, available: true, roles: [] },
    { id: '830000000000000003', name: 'cible', animated: true, available: true, roles: [] },
  );
  const U = { v: USERS.admin!.id, o: USERS.membre!.id, f: USERS.lieutenant!.id, c: USERS.capitaine!.id, a: USERS.officier!.id };
  const m1 = fake.postAs(CH_GEN, U.o, 'Bonsoir le clan ! Quelqu’un pour une sortie ce soir vers 21 h ?', { timestamp: ago(190) });
  const m2 = fake.postAs(CH_GEN, U.v, 'Présent. J’emmène deux recrues pour les former.', {
    timestamp: ago(185),
    replyTo: m1,
    reactions: [{ emoji: { id: null, name: '👍' }, count: 4 }],
  });
  fake.postAs(CH_GEN, U.c, 'Je suis partant aussi. On se retrouve au point habituel.', {
    timestamp: ago(150),
    reactions: [
      { emoji: { id: '830000000000000002', name: 'bravo' }, count: 3 },
      { emoji: { id: null, name: '🔥' }, count: 1 },
    ],
  });
  fake.postAs(CH_GEN, U.f, 'Voici le plan de la route, rien de secret :', {
    timestamp: ago(95),
    attachments: [
      {
        id: '840000000000000001',
        filename: 'plan-route.png',
        url: 'https://cdn.discordapp.com/attachments/0/1/plan-route.png',
        content_type: 'image/png',
        size: 183420,
      },
    ],
  });
  fake.postAs(CH_GEN, U.a, 'Rappel : on ne publie pas de coordonnées en clair ici.', {
    timestamp: ago(60),
    embeds: [{ title: 'Règle du clan', description: 'Les coordonnées restent dans le salon réservé.', color: 0xe6b53f }],
  });
  fake.postAs(CH_GEN, U.o, 'Compris, merci pour le rappel !', { timestamp: ago(12), replyTo: m2 });
  for (let i = 0; i < 6; i++)
    fake.postAs(
      CH_GEN,
      [U.o, U.v, U.c][i % 3]!,
      ['Ça roule.', 'On part dans dix minutes.', 'J’ai pris les munitions.', 'Qui a la radio ?', 'Moi.', 'Parfait.'][i]!,
      { timestamp: ago(240 - i * 7) },
    );
  fake.postAs(CH_ANN, bot, '', {
    timestamp: ago(1500),
    embeds: [{ title: 'Départ collectif samedi', description: 'Inscriptions ouvertes sur le site. (message fictif)', color: 0x7c8cf0 }],
  });
  fake.postAs(CH_OPS, U.a, 'Briefing : trois équipes, un point de ralliement, retour avant minuit.', { timestamp: ago(300) });
  fake.postAs(CH_THREAD, U.c, 'Je propose deux fusils et un véhicule léger par équipe.', { timestamp: ago(280) });
  fake.postAs(CH_THREAD, U.f, 'D’accord, je prends le véhicule.', { timestamp: ago(270) });
  fake.postAs(CH_FORUM, U.o, 'Une page pour suivre les stocks du clan ?', { timestamp: ago(2000) });
}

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
  // Phase 3 (outil de test uniquement) : modèles par défaut Membre / Capitaine / Fondateur.
  await grant(ROLES.membre[0], ...defaultTemplatePermissions('membre'), 'events.view', 'events.respond');
  await grant(ROLES.capitaine[0], ...defaultTemplatePermissions('capitaine'), 'events.view', 'events.respond', 'events.create');
  await grant(ROLES.recrue[0], ...FINANCE_READER_PERMISSIONS); // modèle Recrue : lecture seule des finances
  await grant(ROLES.fondateur[0], ...PERMISSION_KEYS);
  await seedContributions(prisma);
  await seedExpenses(prisma);
  if (process.env.E2E_SEED_DEMO === '1') {
    await seedDemo(prisma);
    await seedEvents(prisma);
    seedDiscordCenterFake();
    // Le compte « proprio » est le propriétaire du faux serveur : ses droits Discord sont complets, comme ceux d'un vrai propriétaire.
    fake.guildOwnerId = OWNER_ID;
    // Rôle du bot de démonstration (jamais Administrateur) : voir/écrire, gérer salons, rôles et messages, déplacer en vocal.
    const botBits = [10n, 11n, 13n, 14n, 16n, 4n, 28n, 24n].reduce((acc, bit) => acc | (1n << bit), 0n);
    fake.addRole('710000000000000099', 'El Zobbot', 6, { permissions: String(botBits) });
    fake.botRoles.push('710000000000000099');
    // SERVER MANAGER (13.7.5) : données fictives ; l'interrupteur d'écriture reste fermé (le site l'indique).
    fake.addChannel('820000000000001020', 'Créer un salon', [], 2).parentId = '820000000000001000';
    await seedManagerDemo(prisma, {
      handlerRoleId: ROLES.lieutenant[0],
      textChannelId: '820000000000001010',
      voiceChannelId: '820000000000001020',
      categoryId: '820000000000001000',
    });
    // Centre Discord : lecture et envoi activés EN DÉMONSTRATION seulement (par défaut, tout est désactivé).
    await prisma.discordCenterSettings.upsert({
      where: { id: 'center' },
      update: { readEnabled: true, sendEnabled: true },
      create: { id: 'center', readEnabled: true, sendEnabled: true },
    });
  }
  process.stdout.write(`Faux Discord prêt sur http://localhost:${PORT}\n`);
}

server.listen(PORT, () => {
  void init();
});
