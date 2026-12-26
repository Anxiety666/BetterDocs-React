import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMMANDS,
  COMMAND_NAMES,
  PERMISSION_KEYS,
  commandsHash,
  desiredCommands,
  getCommandSettings,
  botInviteUrl,
  loadBotConfig,
  prismaDoctorDb,
  runDoctor,
  syncGuildCommands,
  type CommandSettings,
  type RegistrationDeps,
} from '@robrun/core';
import { handleGetDiscordCommands, handleReinstallDiscordCommands, handleUpdateDiscordCommand } from '@/server/handlers/discord-commands';
import { call, json, member, request, type LoginResult } from './phase3-helpers';
import { CAPITAINE, GUILD_ID, OWNER_ID, person, setupCommands, slash, type Ctx } from './phase4-helpers';
import { C } from './phase3-helpers';
import { webEnv } from './helpers';
import { silentLogger } from '../../../test-support/noop';

/**
 * PHASE 4 — enregistrement automatique des commandes, administration depuis le site, publication, configuration du bot.
 * Faux Discord en mémoire + vrai PostgreSQL : l'enregistrement n'a PAS été fait auprès d'un vrai Discord.
 */
let c: Ctx;
const TOKEN = 'test-bot-token-0123456789-0123456789';

beforeEach(async () => {
  c = await setupCommands();
});

const reg = (): RegistrationDeps => ({
  prisma: c.env.deps.prisma,
  discord: c.env.deps.discord,
  guildId: GUILD_ID,
  secrets: [TOKEN],
  logger: silentLogger,
  now: c.env.deps.now,
});
const puts = () => c.env.fake.calls.filter((x) => x.method === 'PUT');

describe('définition des commandes', () => {
  const payload = () => desiredCommands(getDefaults());
  const getDefaults = (): CommandSettings =>
    Object.fromEntries(
      COMMAND_NAMES.map((n) => [n, { command: n, enabled: true, allowPublic: false, version: 0, updatedBy: null, updatedAt: null }]),
    ) as CommandSettings;

  it('les 39 commandes (15 existantes + 17 de la phase 12.1 + 2 de ZOBIUM STRATEGY + 5 de PROGRESSION), sans permission native ni message privé', () => {
    expect(payload().map((p) => p.name)).toEqual([
      // 15 commandes historiques, inchangées et dans le même ordre

      'profil',
      'rapporte',
      'depense',
      'classement',
      'finances',
      'historique',
      'site',
      'aide',
      'banque',
      'recette',
      'decaissement',
      'serveurs',
      'wipe',
      'joueurs',
      'actualites',
      // phase 12.1
      'question',
      'guide',
      'item',
      'cle',
      'arme',
      'comparer',
      'braquage',
      'loot',
      'rentabilite',
      'vehicule',
      'base',
      'recherche',
      'carte',
      'astuce',
      'debutant',
      'police',
      'prison',
      // phase 12.3
      'equipement',
      'progression',
      // phase 13.3
      'niveau',
      'succes',
      'defis',
      'titres',
      'objectifs',
    ]);
    for (const p of payload()) {
      expect(p).toMatchObject({ type: 1, dm_permission: false, default_member_permissions: null });
    }
    // Aucune notion d'administrateur dans les définitions : l'accès est décidé par les permissions du site, à chaque utilisation.
    expect(JSON.stringify(payload()).toLowerCase()).not.toContain('administrator');
  });

  it('respecte les limites de l’API Discord (noms, descriptions, options, ordre des options obligatoires)', () => {
    for (const p of payload()) {
      expect(p.name).toMatch(/^[a-z]{1,32}$/);
      expect(p.description.length).toBeGreaterThanOrEqual(1);
      expect(p.description.length).toBeLessThanOrEqual(100);
      const opts = p.options as { name: string; description: string; required?: boolean; choices?: { name: string; value: string }[] }[];
      expect(opts.length).toBeLessThanOrEqual(25);
      let seenOptional = false;
      for (const o of opts) {
        expect(o.name).toMatch(/^[a-z]{1,32}$/);
        expect(o.description.length).toBeLessThanOrEqual(100);
        expect((o.choices ?? []).length).toBeLessThanOrEqual(25);
        for (const ch of o.choices ?? []) expect(ch.name.length).toBeLessThanOrEqual(100);
        if (o.required) expect(seenOptional).toBe(false);
        else seenOptional = true;
      }
    }
  });

  it('les droits exigés sont ceux du catalogue du site ; la phase 4 n’a ajouté AUCUNE permission (20 + 5 treasury.* de la phase 5)', () => {
    const known = new Set<string>(PERMISSION_KEYS);
    for (const spec of COMMANDS) for (const k of [...spec.required, ...spec.considered]) expect(known.has(k)).toBe(true);
    expect(PERMISSION_KEYS).toHaveLength(64);
    expect(COMMANDS.find((x) => x.name === 'rapporte')!.required).toEqual(['contributions.create']);
    expect(COMMANDS.find((x) => x.name === 'depense')!.required).toEqual(['contributions.create']);
    expect(COMMANDS.find((x) => x.name === 'historique')!.required).toEqual(['contributions.history.view']);
    expect(COMMANDS.find((x) => x.name === 'classement')!.required).toEqual(['contributions.leaderboard.view']);
  });

  it('les écritures et l’historique ne sont jamais publiables', () => {
    for (const n of ['rapporte', 'depense', 'historique', 'aide']) expect(COMMANDS.find((x) => x.name === n)!.shareable).toBe(false);
    expect(COMMANDS.filter((x) => x.shareable).map((x) => x.name)).toEqual([
      'profil',
      'classement',
      'finances',
      'site',
      'banque',
      'serveurs',
      'wipe',
      'joueurs',
      'actualites',
      'question',
      'guide',
      'item',
      'cle',
      'arme',
      'comparer',
      'braquage',
      'loot',
      'rentabilite',
      'vehicule',
      'base',
      'recherche',
      'carte',
      'astuce',
      'debutant',
      'police',
      'prison',
    ]);
    for (const n of ['recette', 'decaissement']) expect(COMMANDS.find((x) => x.name === n)!.shareable).toBe(false);
  });

  it('l’empreinte change dès qu’une commande est désactivée ou qu’une publication est autorisée', () => {
    const base = commandsHash(payload());
    const off = { ...getDefaults(), classement: { command: 'classement', enabled: false, allowPublic: false } } as CommandSettings;
    expect(commandsHash(desiredCommands(off))).not.toBe(base);
    const pub = { ...getDefaults(), profil: { command: 'profil', enabled: true, allowPublic: true } } as CommandSettings;
    expect(commandsHash(desiredCommands(pub))).not.toBe(base);
  });
});

describe('enregistrement automatique sur le serveur configuré', () => {
  it('enregistre les commandes sur LE serveur configuré, avec le jeton du bot, puis ne refait rien tant que rien ne change', async () => {
    const first = await syncGuildCommands(reg());
    expect(first).toEqual({ status: 'registered', count: 39 });
    expect(c.env.fake.guildCommands.map((x) => x.name)).toEqual(COMMANDS.map((x) => x.name));
    expect(puts()).toHaveLength(1);
    expect(puts()[0]!.path).toBe(`/applications/${c.env.fake.application.id}/guilds/${GUILD_ID}/commands`);
    expect(puts()[0]!.auth).toBe(`Bot ${TOKEN}`);
    const state = await c.env.deps.prisma.discordCommandRegistration.findUniqueOrThrow({ where: { id: 'guild' } });
    expect(state).toMatchObject({ status: 'ok', commandCount: 39, lastError: null, applicationId: c.env.fake.application.id });
    expect(await c.env.deps.prisma.auditLog.count({ where: { action: 'discord_command.registered' } })).toBe(1);
    expect(await syncGuildCommands(reg())).toEqual({ status: 'unchanged', count: 39 });
    expect(puts()).toHaveLength(1); // idempotent : aucun nouvel appel
  });

  it('désactiver une commande la retire du serveur ; la réactiver la remet', async () => {
    await syncGuildCommands(reg());
    await c.env.deps.prisma.discordCommandSetting.create({ data: { command: 'classement', enabled: false } });
    expect((await syncGuildCommands(reg())).status).toBe('registered');
    expect(c.env.fake.guildCommands.map((x) => x.name)).not.toContain('classement');
    expect(c.env.fake.guildCommands).toHaveLength(38);
    await c.env.deps.prisma.discordCommandSetting.update({ where: { command: 'classement' }, data: { enabled: true } });
    await syncGuildCommands(reg());
    expect(c.env.fake.guildCommands.map((x) => x.name)).toContain('classement');
  });

  it('l’option « publier » n’apparaît que sur les commandes publiables dont la publication est autorisée', async () => {
    await c.env.deps.prisma.discordCommandSetting.createMany({
      data: [
        { command: 'profil', allowPublic: true },
        { command: 'historique', allowPublic: true }, // valeur incohérente en base : ignorée
      ],
    });
    await syncGuildCommands(reg());
    const opts = (n: string) => (c.env.fake.guildCommands.find((x) => x.name === n)!.options as { name: string }[]).map((o) => o.name);
    expect(opts('profil')).toContain('publier');
    expect(opts('historique')).not.toContain('publier');
    expect(opts('classement')).not.toContain('publier');
    expect(opts('rapporte')).not.toContain('publier');
  });

  it('la lecture des réglages elle-même n’expose jamais une publication sur une commande non publiable', async () => {
    await c.env.deps.prisma.discordCommandSetting.createMany({
      data: ['historique', 'rapporte', 'depense', 'aide'].map((command) => ({ command, allowPublic: true })),
    });
    const settings = await getCommandSettings(c.env.deps.prisma);
    for (const n of ['historique', 'rapporte', 'depense', 'aide'] as const) expect(settings[n].allowPublic).toBe(false);
  });

  it('« Réinstaller » force un nouvel enregistrement même sans changement', async () => {
    await syncGuildCommands(reg());
    const admin = await member(c.env, 'fondateur', [C.FONDATEUR]);
    expect((await reinstall(admin.session)).status).toBe(200);
    expect(await c.env.deps.prisma.auditLog.count({ where: { action: 'discord_command.reinstall_requested' } })).toBe(1);
    c.env.advance(1_000);
    expect((await syncGuildCommands(reg())).status).toBe('registered');
    expect(puts()).toHaveLength(2);
    expect(await syncGuildCommands(reg())).toMatchObject({ status: 'unchanged' });
  });

  it('refus de Discord (bot invité sans « applications.commands ») : erreur claire et nettoyée, puis rétablissement', async () => {
    c.env.fake.commandsStatus = 403;
    const out = await syncGuildCommands(reg());
    expect(out.status).toBe('failed');
    if (out.status === 'failed') {
      expect(out.message).toContain('applications.commands');
      expect(out.message).not.toContain(TOKEN);
    }
    const state = await c.env.deps.prisma.discordCommandRegistration.findUniqueOrThrow({ where: { id: 'guild' } });
    expect(state.status).toBe('error');
    expect(state.lastError).not.toContain(TOKEN);
    c.env.fake.commandsStatus = null;
    expect((await syncGuildCommands(reg())).status).toBe('registered');
    expect((await c.env.deps.prisma.discordCommandRegistration.findUniqueOrThrow({ where: { id: 'guild' } })).lastError).toBeNull();
  });

  it('Discord injoignable : échec enregistré, aucune exception, aucune commande modifiée', async () => {
    c.env.fake.down = true;
    expect((await syncGuildCommands(reg())).status).toBe('failed');
    c.env.fake.down = false;
    expect(c.env.fake.guildCommands).toHaveLength(0);
  });

  it('jeton refusé : message explicite sans fuite du jeton', async () => {
    c.env.fake.botToken = 'autre-jeton-0123456789-0123456789-abc';
    const out = await syncGuildCommands(reg());
    expect(out.status).toBe('failed');
    expect(JSON.stringify(out)).not.toContain(TOKEN);
  });
});

// ---------------------------------------------------------------------------------------------- administration

const getAll = (s: LoginResult | null) => handleGetDiscordCommands(c.env.deps, request('/api/admin/discord-commands', s ? call(s) : {}));
const patch = (s: LoginResult | null, command: string, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleUpdateDiscordCommand(
    c.env.deps,
    request(`/api/admin/discord-commands/${command}`, { method: 'PATCH', ...(s ? call(s) : {}), body, ...extra }),
    command,
  );
const reinstall = (s: LoginResult | null, extra: Parameters<typeof request>[1] = {}) =>
  handleReinstallDiscordCommands(
    c.env.deps,
    request('/api/admin/discord-commands/reinstall', { method: 'POST', ...(s ? call(s) : {}), body: {}, ...extra }),
  );

const VIEW_ROLE = '740000000000000001'; // admin.access + settings.view
const MANAGE_ROLE = '740000000000000002'; // admin.access + settings.view + settings.manage
const NO_ADMIN = '740000000000000003'; // settings.manage SANS admin.access

async function adminRoles() {
  const db = c.env.deps.prisma;
  for (const [id, perms] of [
    [VIEW_ROLE, ['admin.access', 'settings.view']],
    [MANAGE_ROLE, ['admin.access', 'settings.view', 'settings.manage']],
    [NO_ADMIN, ['settings.view', 'settings.manage']],
  ] as const) {
    c.env.fake.addRole(id, `Rôle ${id.slice(-1)}`, 60);
    await db.discordRole.create({ data: { id, name: `Rôle ${id.slice(-1)}`, position: 60 } });
    await db.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
}

describe('administration depuis le site', () => {
  it('lecture : 401 sans session ; 403 sans droits ; état complet pour settings.view (lecture seule)', async () => {
    await adminRoles();
    expect((await getAll(null)).status).toBe(401);
    const plain = await member(c.env, 'simple', [C.MEMBRE]);
    expect((await getAll(plain.session)).status).toBe(403);
    const noAdmin = await member(c.env, 'sansadmin', [NO_ADMIN]);
    expect((await getAll(noAdmin.session)).status).toBe(403);
    const viewer = await member(c.env, 'lecteur', [VIEW_ROLE]);
    const res = await getAll(viewer.session);
    expect(res.status).toBe(200);
    const body = await json<{
      canManage: boolean;
      commands: { name: string; requires: { label: string }[]; setting: { enabled: boolean; allowPublic: boolean } }[];
      registration: { status: string };
    }>(res);
    expect(body.canManage).toBe(false);
    expect(body.commands.map((x) => x.name)).toEqual(COMMAND_NAMES);
    expect(body.commands.every((x) => x.setting.enabled && !x.setting.allowPublic)).toBe(true); // défauts : activées, jamais publiques
    expect(body.commands.find((x) => x.name === 'rapporte')!.requires[0]!.label).toContain('Enregistrer');
    expect(body.registration.status).toBe('never');
    const manager = await member(c.env, 'gestionnaire', [MANAGE_ROLE]);
    expect((await json<{ canManage: boolean }>(await getAll(manager.session))).canManage).toBe(true);
  });

  it('modification : exige settings.manage + admin.access ; refuse sans CSRF ni origine ; auditée ; demande une réinstallation', async () => {
    await adminRoles();
    const viewer = await member(c.env, 'lecteur', [VIEW_ROLE]);
    const noAdmin = await member(c.env, 'sansadmin', [NO_ADMIN]);
    const manager = await member(c.env, 'gestionnaire', [MANAGE_ROLE]);
    const body = { enabled: false, expectedVersion: 0 };
    expect((await patch(null, 'classement', body)).status).toBe(401);
    expect((await patch(viewer.session, 'classement', body)).status).toBe(403);
    expect((await patch(noAdmin.session, 'classement', body)).status).toBe(403);
    expect((await patch(manager.session, 'classement', body, { csrf: 'faux' })).status).toBe(403);
    expect((await patch(manager.session, 'classement', body, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await patch(manager.session, 'classement', body, { origin: null })).status).toBe(403);
    expect((await getCommandSettings(c.env.deps.prisma)).classement.enabled).toBe(true); // rien n'a changé

    const ok = await patch(manager.session, 'classement', body);
    expect(ok.status).toBe(200);
    const snap = await json<{
      commands: { name: string; setting: { enabled: boolean; version: number } }[];
      registration: { pending: boolean };
    }>(ok);
    expect(snap.commands.find((x) => x.name === 'classement')!.setting).toMatchObject({ enabled: false, version: 1 });
    expect(snap.registration.pending).toBe(true);
    const [log] = await c.env.deps.prisma.auditLog.findMany({ where: { action: 'discord_command.updated' } });
    expect(log).toMatchObject({
      actorName: 'gestionnaire',
      targetId: 'classement',
      details: { before: { enabled: true, allowPublic: false }, after: { enabled: false, allowPublic: false } },
    });
  });

  it('versions concurrentes : la seconde écriture obsolète est refusée (409), rien n’est écrasé', async () => {
    await adminRoles();
    const manager = await member(c.env, 'gestionnaire', [MANAGE_ROLE]);
    expect((await patch(manager.session, 'finances', { enabled: false, expectedVersion: 0 })).status).toBe(200);
    const stale = await patch(manager.session, 'finances', { enabled: true, expectedVersion: 0 });
    expect(stale.status).toBe(409);
    expect((await getCommandSettings(c.env.deps.prisma)).finances.enabled).toBe(false);
    expect((await patch(manager.session, 'finances', { enabled: true, expectedVersion: 1 })).status).toBe(200);
  });

  it('validation stricte : commande inconnue, champ inconnu, corps vide, publication d’une commande non publiable', async () => {
    await adminRoles();
    const manager = await member(c.env, 'gestionnaire', [MANAGE_ROLE]);
    expect((await patch(manager.session, 'inconnue', { enabled: false, expectedVersion: 0 })).status).toBe(404);
    expect((await patch(manager.session, 'profil', { enabled: false, expectedVersion: 0, extra: 1 })).status).toBe(400);
    expect((await patch(manager.session, 'profil', { enabled: 'oui', expectedVersion: 0 })).status).toBe(400);
    expect((await patch(manager.session, 'profil', { expectedVersion: 0 })).status).toBe(400);
    expect((await patch(manager.session, 'historique', { allowPublic: true, expectedVersion: 0 })).status).toBe(422);
    expect((await patch(manager.session, 'rapporte', { allowPublic: true, expectedVersion: 0 })).status).toBe(422);
    expect(await c.env.deps.prisma.discordCommandSetting.count()).toBe(0);
    expect((await patch(manager.session, 'profil', { allowPublic: true, expectedVersion: 0 })).status).toBe(200);
    expect((await getCommandSettings(c.env.deps.prisma)).profil.allowPublic).toBe(true);
  });

  it('réinstallation : exige les droits de gestion, CSRF et origine ; auditée', async () => {
    await adminRoles();
    const viewer = await member(c.env, 'lecteur', [VIEW_ROLE]);
    const manager = await member(c.env, 'gestionnaire', [MANAGE_ROLE]);
    expect((await reinstall(null)).status).toBe(401);
    expect((await reinstall(viewer.session)).status).toBe(403);
    expect((await reinstall(manager.session, { csrf: 'faux' })).status).toBe(403);
    expect((await reinstall(manager.session)).status).toBe(200);
    expect((await c.env.deps.prisma.discordCommandRegistration.findUniqueOrThrow({ where: { id: 'guild' } })).requestedAt).not.toBeNull();
  });

  it('les permissions d’UTILISATION des commandes restent celles des rôles : régler une commande n’accorde aucun droit', async () => {
    await adminRoles();
    const manager = await member(c.env, 'gestionnaire', [MANAGE_ROLE]);
    await patch(manager.session, 'rapporte', { enabled: true, expectedVersion: 0 });
    const plain = await person(c, 'simple2', []);
    expect((await slash(c, 'rapporte', plain.id, { joueur: manager.id, montant: '1' })).text).toContain('droits nécessaires');
    expect(
      await c.env.deps.prisma.rolePermission.count({ where: { roleId: { in: [VIEW_ROLE] }, permission: { startsWith: 'contributions' } } }),
    ).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------- publication

describe('réponses privées par défaut ; publication seulement si explicitement autorisée', () => {
  let cap: { id: string };
  beforeEach(async () => {
    cap = await person(c, 'capitaine', [CAPITAINE]);
  });
  const allow = (command: string) =>
    c.env.deps.prisma.discordCommandSetting.upsert({
      where: { command },
      create: { command, allowPublic: true },
      update: { allowPublic: true },
    });

  it('par défaut (publication non autorisée), « publier » est ignoré : réponse privée uniquement', async () => {
    const i = await slash(c, 'profil', cap.id, { joueur: cap.id, publier: true });
    expect(i.follows).toHaveLength(0);
    expect(i.text).toContain('Profil financier');
    expect(i.deferred).toBe(1);
  });

  it('autorisée + demandée : publication dans le salon, la réponse privée confirme ; non demandée : reste privée', async () => {
    await allow('profil');
    const pub = await slash(c, 'profil', cap.id, { joueur: cap.id, publier: true });
    expect(pub.follows).toHaveLength(1);
    expect(JSON.stringify(pub.follows[0])).toContain('Profil financier');
    expect(pub.follows[0]!.allowedMentions).toEqual({ parse: [] });
    expect(pub.text).toContain('Réponse publiée');
    const priv = await slash(c, 'profil', cap.id, { joueur: cap.id });
    expect(priv.follows).toHaveLength(0);
    expect(priv.text).toContain('Profil financier');
  });

  it('la publication ne montre que ce que l’utilisateur a le droit de voir', async () => {
    await allow('finances');
    const rec = await person(c, 'recrue', ['1571926243769581578']);
    const pub = await slash(c, 'finances', rec.id, { publier: true });
    expect(pub.follows).toHaveLength(1);
    expect(JSON.stringify(pub.follows[0])).not.toContain('commentaire');
  });

  it('historique, écritures et aide ne sont JAMAIS publiés, même si la base l’autorisait par erreur', async () => {
    for (const command of ['historique', 'rapporte', 'depense', 'aide']) await allow(command);
    const target = await person(c, 'cible', []);
    for (const [name, opts] of [
      ['historique', { joueur: target.id, publier: true }],
      ['rapporte', { joueur: target.id, montant: '5', publier: true }],
      ['depense', { joueur: target.id, montant: '5', publier: true }],
      ['aide', { publier: true }],
    ] as const) {
      const i = await slash(c, name, cap.id, opts);
      expect(i.follows).toHaveLength(0);
      expect(i.deferred).toBe(1);
    }
  });

  it('une erreur ou un refus n’est jamais public, même avec « publier »', async () => {
    await allow('classement');
    const plain = await person(c, 'simple3', []);
    const denied = await slash(c, 'classement', plain.id, { publier: true });
    expect(denied.follows).toHaveLength(0);
    expect(denied.text).toContain('droits nécessaires');
    c.env.fake.down = true;
    c.env.advance(11_000);
    const down = await slash(c, 'classement', cap.id, { publier: true });
    expect(down.follows).toHaveLength(0);
    c.env.fake.down = false;
  });

  it('/site : lien publiable seulement si autorisé', async () => {
    const off = await slash(c, 'site', cap.id, { publier: true });
    expect(off.follows).toHaveLength(0);
    await allow('site');
    const on = await slash(c, 'site', cap.id, { publier: true });
    expect(on.follows).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------- configuration du bot

describe('configuration du bot : variables facultatives', () => {
  const base = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/robrun',
    DISCORD_BOT_TOKEN: TOKEN,
    DISCORD_GUILD_ID: GUILD_ID,
  };

  it('sans les nouvelles variables, le bot démarre comme avant (aucun administrateur, lien du site absent)', () => {
    const cfg = loadBotConfig(base);
    expect(cfg.ownerDiscordId).toBe('');
    expect(cfg.siteUrl).toBeNull();
  });

  it('ADMIN_DISCORD_USER_ID et SITE_URL sont pris en compte ; à défaut, l’origine de DISCORD_REDIRECT_URI', () => {
    expect(loadBotConfig({ ...base, ADMIN_DISCORD_USER_ID: OWNER_ID, SITE_URL: 'https://clan.example/' })).toMatchObject({
      ownerDiscordId: OWNER_ID,
      siteUrl: 'https://clan.example',
    });
    expect(loadBotConfig({ ...base, DISCORD_REDIRECT_URI: 'https://clan.example/api/auth/callback' }).siteUrl).toBe('https://clan.example');
    expect(loadBotConfig({ ...base, SITE_URL: 'https://a.example', DISCORD_REDIRECT_URI: 'https://b.example/cb' }).siteUrl).toBe(
      'https://a.example',
    );
  });

  it('valeurs invalides refusées', () => {
    expect(() => loadBotConfig({ ...base, ADMIN_DISCORD_USER_ID: 'pas-un-id' })).toThrow();
    expect(() => loadBotConfig({ ...base, SITE_URL: 'pas une url' })).toThrow();
  });
});

// ---------------------------------------------------------------------------------------------- installation Discord

describe('installation : invitation sans « Administrateur » et diagnostic', () => {
  it('le lien d’invitation demande « bot » + « applications.commands » avec permissions=0 (jamais Administrateur)', () => {
    const url = botInviteUrl('222222222222222222', GUILD_ID);
    const q = new URL(url).searchParams;
    expect(q.get('scope')).toBe('bot applications.commands');
    expect(q.get('permissions')).toBe('0');
    expect(q.get('guild_id')).toBe(GUILD_ID);
    expect(url).not.toMatch(/permissions=(?!0(&|$))/);
  });

  const doctor = async (row: Awaited<ReturnType<NonNullable<ReturnType<typeof prismaDoctorDb>['commandRegistration']>>>) => {
    const db = { ...prismaDoctorDb(c.env.deps.prisma), commandRegistration: () => Promise.resolve(row) };
    const rs = await runDoctor({ env: webEnv(), db, skipDiscord: true, skipWeb: true });
    return rs.find((r) => r.title === 'Commandes Discord');
  };

  it('enregistrement réussi : ok ; jamais enregistré : avertissement ; aucune ligne : rien d’ajouté', async () => {
    expect(await doctor({ status: 'ok', registeredAt: new Date(), commandCount: 11, lastError: null })).toMatchObject({ status: 'ok' });
    expect(await doctor({ status: 'never', registeredAt: null, commandCount: 0, lastError: null })).toMatchObject({ status: 'warn' });
    expect(await doctor(null)).toBeUndefined();
  });

  it('enregistrement en échec : erreur avec le lien d’invitation exact', async () => {
    const r = await doctor({
      status: 'error',
      registeredAt: null,
      commandCount: 0,
      lastError: 'Discord refuse l’enregistrement (HTTP 403).',
    });
    expect(r?.status).toBe('fail');
    expect(r?.detail).toContain('HTTP 403');
    expect(r?.hint).toContain('scope=bot%20applications.commands&permissions=0');
    expect(r?.hint).not.toMatch(/administrat/i);
  });
});
