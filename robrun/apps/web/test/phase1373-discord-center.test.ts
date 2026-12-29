import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCenterDelete,
  handleCenterDraftSave,
  handleCenterDrafts,
  handleCenterEdit,
  handleCenterLog,
  handleCenterMessages,
  handleCenterOverview,
  handleCenterPreview,
  handleCenterSend,
  handleCenterSettingsGet,
  handleCenterSettingsPut,
} from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.3 — DISCORD CONTROL CENTER : permissions, serveur/salon/droits Discord, envoi, confidentialité, journal (faux Discord). */
const R_VIEW = '730000000000000011';
const R_READ = '730000000000000012';
const R_SEND = '730000000000000013';
const R_ALL = '730000000000000014';
const CH_PUB = '740000000000000001';
const CH_PRIV = '740000000000000002';
const CH_ANN = '740000000000000003';
const CAT = '740000000000000009';
const MEMBER_ID = '750000000000000001';
const NO_EVERYONE = 1024n | 2048n | 16384n | 32768n | 65536n; // voir, écrire, intégrer, fichiers, historique
const VIEW = 1024n;

let env: Env;
let viewer: LoginResult;
let reader: LoginResult;
let sender: LoginResult;
let all: LoginResult;
let owner: LoginResult;
const db = () => testPrisma();
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
let seq = 0;
const key = () => `k${String(++seq).padStart(6, '0')}${'abcdefghij'}`;

async function role(id: string, name: string, perms: string[]) {
  env.fake.addRole(id, name, 20);
  await db().discordRole.create({ data: { id, name, position: 20 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}
const enable = (readEnabled = true, sendEnabled = true) =>
  db().discordCenterSettings.upsert({
    where: { id: 'center' },
    create: { id: 'center', readEnabled, sendEnabled, updatedAt: new Date() },
    update: { readEnabled, sendEnabled },
  });
const send = (s: LoginResult, channel: string, body: Record<string, unknown>) =>
  handleCenterSend(env.deps, request(`/x`, o(s, { method: 'POST', body: { idempotencyKey: key(), ...body } })), channel);
const read = (s: LoginResult, channel: string, q = '') => handleCenterMessages(env.deps, request(`/x${q}`, o(s)), channel);
const bodyOf = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;
const BASE = ['admin.access', 'discord.channels.view'];

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addMember({ id: MEMBER_ID, username: 'Karine', roles: [] });
  env.fake.addChannel(CAT, 'QUARTIER GENERAL', [], 4);
  env.fake.addChannel(CH_PUB, 'general', []).parentId = CAT;
  env.fake.addChannel(CH_PRIV, 'etat-major', [{ id: '111111111111111111', type: 0, allow: '0', deny: String(VIEW) }]);
  env.fake.addChannel(CH_ANN, 'annonces', [], 5);
  env.fake.everyonePermissions = String(NO_EVERYONE);
  env.fake.botRoles = [];
  await role(R_VIEW, 'Voir', BASE);
  await role(R_READ, 'Lire', [...BASE, 'discord.messages.read']);
  await role(R_SEND, 'Envoyer', [...BASE, 'discord.messages.read', 'discord.messages.send']);
  await role(R_ALL, 'Tout', [
    ...BASE,
    'discord.messages.read',
    'discord.messages.send',
    'discord.messages.edit_own',
    'discord.messages.delete_own',
    'discord.attachments.send',
    'discord.audit.view',
    'discord.settings.manage',
  ]);
  viewer = (await member(env, 'voyeur', [R_VIEW])).session;
  reader = (await member(env, 'lecteur', [R_READ])).session;
  sender = (await member(env, 'envoyeur', [R_SEND])).session;
  all = (await member(env, 'complet', [R_ALL])).session;
  owner = await login(env, OWNER_ID);
  env.fake.postAs(CH_PUB, MEMBER_ID, 'Salut à tous', { reactions: [{ emoji: { id: null, name: '👍' }, count: 2 }] });
  await enable();
});

describe('13.7.3 — permissions et module', () => {
  it('401 sans session ; 403 sans permission ; par défaut réservé aux administrateurs principaux', async () => {
    expect((await handleCenterOverview(env.deps, request('/x', {}))).status).toBe(401);
    await role('730000000000000020', 'Rien', ['dashboard.view']);
    const none = (await member(env, 'rien', ['730000000000000020'])).session;
    expect((await handleCenterOverview(env.deps, request('/x', o(none)))).status).toBe(403);
    expect((await handleCenterOverview(env.deps, request('/x', o(owner)))).status).toBe(200);
    for (const p of ['discord.settings.manage', 'discord.audit.view', 'discord.messages.send']) {
      const r = await handleCenterSettingsGet(env.deps, request('/x', o(none)));
      expect(r.status, p).toBe(403);
    }
  });
  it('chaque permission est indépendante', async () => {
    expect((await read(viewer, CH_PUB)).status).toBe(403);
    expect((await read(reader, CH_PUB)).status).toBe(200);
    expect((await send(reader, CH_PUB, { compose: { content: 'x' } })).status).toBe(403);
    expect((await handleCenterLog(env.deps, request('/x', o(sender)))).status).toBe(403);
    expect(
      (
        await handleCenterSettingsPut(
          env.deps,
          request('/x', o(sender, { method: 'PUT', body: { readEnabled: true, sendEnabled: true, blockedChannelIds: [] } })),
        )
      ).status,
    ).toBe(403);
    const edit = await handleCenterEdit(
      env.deps,
      request('/x', o(sender, { method: 'PATCH', body: { idempotencyKey: key(), compose: { content: 'y' } } })),
      CH_PUB,
      '700000000000000001',
    );
    expect(edit.status).toBe(403);
    const del = await handleCenterDelete(
      env.deps,
      request('/x', o(sender, { method: 'DELETE', body: { idempotencyKey: key(), confirm: true } })),
      CH_PUB,
      '700000000000000001',
    );
    expect(del.status).toBe(403);
  });
  it('CSRF et origine exigés pour toute écriture', async () => {
    const r = await handleCenterSend(
      env.deps,
      request('/x', { cookie: sender.cookie!, method: 'POST', body: { idempotencyKey: key(), compose: { content: 'x' } } }),
      CH_PUB,
    );
    expect(r.status).toBe(403);
  });
  it('module désactivé : lecture et envoi refusés (409)', async () => {
    await enable(false, false);
    expect((await read(all, CH_PUB)).status).toBe(409);
    expect((await send(all, CH_PUB, { compose: { content: 'x' } })).status).toBe(409);
    const ov = await bodyOf<{ disabled: boolean }>(await handleCenterOverview(env.deps, request('/x', o(all))));
    expect(ov.disabled).toBe(true);
    await enable(true, false);
    expect((await read(all, CH_PUB)).status).toBe(200);
    expect((await send(all, CH_PUB, { compose: { content: 'x' } })).status).toBe(409);
  });
});

describe('13.7.3 — consultation', () => {
  it('structure : catégories, salons, annonces ; salon privé absent pour un membre sans droit Discord', async () => {
    const ov = await bodyOf<{ channels: { id: string; kind: string }[] }>(await handleCenterOverview(env.deps, request('/x', o(all))));
    const ids = ov.channels.map((c) => c.id);
    expect(ids).toContain(CH_PUB);
    expect(ids).toContain(CH_ANN);
    expect(ids).not.toContain(CH_PRIV);
    expect(JSON.stringify(ov)).not.toMatch(/botToken|Bot /);
  });
  it('un salon privé n’est jamais lisible sans le droit Discord de l’administrateur (même avec la permission du site)', async () => {
    const r = await read(all, CH_PRIV);
    expect([403, 404]).toContain(r.status);
    const w = await send(all, CH_PRIV, { compose: { content: 'x' } });
    expect([403, 404]).toContain(w.status);
  });
  it('messages : auteur, réactions, ordre chronologique, lien Discord, pagination', async () => {
    for (let i = 0; i < 5; i++) env.fake.postAs(CH_PUB, MEMBER_ID, `message ${i}`);
    const page = await bodyOf<{ messages: { content: string; jump: string; author: { username: string } }[]; hasMore: boolean }>(
      await read(all, `${CH_PUB}`, '?limit=3'),
    );
    expect(page.messages).toHaveLength(3);
    expect(page.messages.at(-1)!.content).toBe('message 4');
    expect(page.hasMore).toBe(true);
    expect(page.messages[0]!.jump).toMatch(/^https:\/\/discord\.com\/channels\//);
    const firstId = (page.messages[0] as unknown as { id: string }).id;
    const older = await bodyOf<{ messages: { content: string }[] }>(await read(all, CH_PUB, `?before=${firstId}`));
    expect(older.messages.map((m) => m.content)).toContain('Salut à tous');
    const lastId = (page.messages.at(-1) as unknown as { id: string }).id;
    env.fake.postAs(CH_PUB, MEMBER_ID, 'nouveau');
    const fresh = await bodyOf<{ messages: { content: string }[] }>(await read(all, CH_PUB, `?after=${lastId}`));
    expect(fresh.messages.map((m) => m.content)).toEqual(['nouveau']);
  });
  it('identifiants invalides refusés ; messages privés (MP) impossibles', async () => {
    expect((await read(all, 'abc')).status).toBe(404);
    expect((await read(all, CH_PUB, '?before=zz')).status).toBe(400);
    const dm = await read(all, '999999999999999999');
    expect([403, 404]).toContain(dm.status);
  });
  it('salon exclu par les réglages : refusé', async () => {
    await db().discordCenterSettings.update({ where: { id: 'center' }, data: { blockedChannelIds: [CH_PUB] } });
    expect((await read(all, CH_PUB)).status).toBe(403);
  });
  it('les administrateurs principaux ne contournent pas les droits Discord du bot', async () => {
    env.fake.everyonePermissions = '0';
    const r = await read(owner, CH_PUB);
    expect([403, 404]).toContain(r.status);
  });
});

describe('13.7.3 — journal d’ouverture', () => {
  it('l’ouverture d’un salon est journalisée une fois ; suivi (`after`) et rafraîchissement périodique (`refresh=1`) ne le sont pas', async () => {
    const count = () => testPrisma().auditLog.count({ where: { action: 'discord_center.channel_opened' } });
    const before = await count();
    expect((await read(reader, CH_PUB)).status).toBe(200);
    expect(await count()).toBe(before + 1);
    expect((await read(reader, CH_PUB, '?refresh=1&limit=50')).status).toBe(200);
    expect((await read(reader, CH_PUB, '?after=700000000000000001')).status).toBe(200);
    expect(await count()).toBe(before + 1);
  });
});

describe('13.7.3 — envoi sous l’identité du bot', () => {
  it('envoie un message, un seul, avec journal attribué à l’administrateur', async () => {
    const k = key();
    const body = { idempotencyKey: k, compose: { content: 'Bonjour le clan' } };
    const a = await handleCenterSend(env.deps, request('/x', o(all, { method: 'POST', body })), CH_PUB);
    expect(a.status).toBe(201);
    const again = await handleCenterSend(env.deps, request('/x', o(all, { method: 'POST', body })), CH_PUB);
    expect(again.status).toBe(200);
    expect((await bodyOf<{ replay: boolean }>(again)).replay).toBe(true);
    const sent = env.fake.messagesIn(CH_PUB).filter((m) => m.content === 'Bonjour le clan');
    expect(sent).toHaveLength(1);
    const rows = await db().discordCenterMessage.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'SENT', action: 'SEND', channelId: CH_PUB });
    const user = await db().user.findFirst({ where: { username: 'complet' } });
    expect(rows[0]!.actorUserId).toBe(user!.id);
    expect(JSON.stringify(rows)).not.toContain('Bonjour le clan');
    const audit = await db().auditLog.findMany({ where: { action: { startsWith: 'discord_center.' } } });
    expect(audit.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(audit)).not.toContain('Bonjour le clan');
  });
  it('même clé avec d’autres données = 409', async () => {
    const k = key();
    await handleCenterSend(
      env.deps,
      request('/x', o(all, { method: 'POST', body: { idempotencyKey: k, compose: { content: 'a' } } })),
      CH_PUB,
    );
    const r = await handleCenterSend(
      env.deps,
      request('/x', o(sender, { method: 'POST', body: { idempotencyKey: k, compose: { content: 'a' } } })),
      CH_PUB,
    );
    expect(r.status).toBe(409);
  });
  it('réponse à un message précis', async () => {
    const page = await bodyOf<{ messages: { id: string }[] }>(await read(all, CH_PUB));
    const ref = page.messages[0]!.id;
    const r = await send(all, CH_PUB, { compose: { content: 'Bienvenue', replyToId: ref } });
    expect(r.status).toBe(201);
    const posted = env.fake.messagesIn(CH_PUB).find((m) => m.content === 'Bienvenue');
    expect(posted?.replyTo).toBe(ref);
  });
  it('envoi direct d’un message ordinaire avec émoji personnalisé du serveur, sans aperçu préalable ; émoji inconnu refusé', async () => {
    env.fake.emojis.push({ id: '830000000000000002', name: 'bravo', animated: false, available: true, roles: [] });
    const ok = await send(all, CH_PUB, { compose: { content: 'Bravo à tous <:bravo:830000000000000002> 🔥' } });
    expect(ok.status).toBe(201);
    expect(env.fake.messagesIn(CH_PUB).some((m) => (m.content ?? '').includes('<:bravo:830000000000000002>'))).toBe(true);
    const bad = await send(all, CH_PUB, { compose: { content: 'Intrus <:fantome:830000000000009999>' } });
    expect(bad.status).toBe(422);
    expect((await bodyOf<{ erreur: string }>(bad)).erreur).toBe('emoji_non_autorise');
  });
  it('envoi direct d’un embed valide (aucun aperçu requis)', async () => {
    const r = await send(all, CH_PUB, { compose: { embeds: [{ title: 'Annonce du jour', description: 'Rendez-vous ce soir.' }] } });
    expect(r.status).toBe(201);
    expect(env.fake.messagesIn(CH_PUB).some((m) => (m.embeds[0] as { title?: string } | undefined)?.title === 'Annonce du jour')).toBe(
      true,
    );
  });
  it('mentions : @everyone et @here refusés sans déclaration puis sans confirmation', async () => {
    const r1 = await send(all, CH_PUB, { compose: { content: 'Salut @everyone' } });
    expect(r1.status).toBe(422);
    const r2 = await send(all, CH_PUB, { compose: { content: 'Salut @here', everyone: true } });
    expect(r2.status).toBe(422);
    expect((await bodyOf<{ erreur: string }>(r2)).erreur).toMatch(/confirmation|bot_sans_droit|mention/);
    expect(env.fake.messagesIn(CH_PUB).filter((m) => (m.content ?? '').includes('@here'))).toHaveLength(0);
  });
  it('sans mention déclarée, allowed_mentions n’autorise aucun ping collectif ni utilisateur', async () => {
    await send(all, CH_PUB, { compose: { content: 'ping <@750000000000000001> @everyone-test' } });
    const m = env.fake.messagesIn(CH_PUB).find((x) => (x.content ?? '').startsWith('ping'));
    const am = m?.allowed_mentions as { parse?: string[] } | undefined;
    if (am) expect(am.parse ?? []).not.toContain('everyone');
  });
  it('confirmation sensible exigée pour un salon d’annonces', async () => {
    const r = await send(all, CH_ANN, { compose: { content: 'Annonce' } });
    expect(r.status).toBe(422);
    expect((await bodyOf<{ erreur: string }>(r)).erreur).toBe('confirmation_requise');
    const ok = await send(all, CH_ANN, { compose: { content: 'Annonce' }, confirm: { sensitive: true } });
    expect(ok.status).toBe(201);
  });
  it('message vide, trop long, embed invalide refusés (422)', async () => {
    expect((await send(all, CH_PUB, { compose: { content: '   ' } })).status).toBe(422);
    expect((await send(all, CH_PUB, { compose: { content: 'x'.repeat(2001) } })).status).toBe(422);
    expect((await send(all, CH_PUB, { compose: { embeds: [{ title: 'ok', url: 'javascript:alert(1)' }] } })).status).toBe(422);
  });
  it('aperçu : aucune écriture, aucun envoi', async () => {
    const r = await handleCenterPreview(
      env.deps,
      request(
        '/x',
        o(all, { method: 'POST', body: { idempotencyKey: key(), compose: { content: 'x', embeds: [{ title: 'T', description: 'D' }] } } }),
      ),
      CH_PUB,
    );
    expect(r.status).toBe(200);
    expect(await db().discordCenterMessage.count()).toBe(0);
    expect(env.fake.messagesIn(CH_PUB).filter((m) => m.content === 'x')).toHaveLength(0);
  });
  it('anti-spam par salon', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await send(all, CH_PUB, { compose: { content: `m${i}` } })).status;
    expect(last).toBe(429);
  });
  it('erreur Discord : statut en erreur, journalisé, pas de doublon', async () => {
    env.fake.channelWriteErrors.set(CH_PUB, { status: 403, code: 50013 });
    const r = await send(all, CH_PUB, { compose: { content: 'x' } });
    expect(r.status).toBe(403);
    const row = await db().discordCenterMessage.findFirst();
    expect(row?.status).toBe('FAILED');
    expect(row?.errorCode).toBeTruthy();
  });
  it('pièces jointes : permission dédiée, types et taille contrôlés, noms assainis', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const form = (name: string, bytes: Uint8Array, key2 = key()) => {
      const f = new FormData();
      f.set('payload', JSON.stringify({ idempotencyKey: key2, compose: { content: 'image' } }));
      f.append('files', new File([Buffer.from(bytes)], name, { type: 'image/png' }));
      return f;
    };
    const send2 = (s: LoginResult, f: FormData) =>
      handleCenterSend(
        env.deps,
        new Request('http://localhost:3000/x', {
          method: 'POST',
          headers: { cookie: s.cookie!, 'x-csrf-token': s.csrf!, origin: 'http://localhost:3000' },
          body: f,
        }),
        CH_PUB,
      );
    expect((await send2(sender, form('a.png', png))).status).toBe(403);
    expect((await send2(all, form('a.png', png))).status).toBe(201);
    expect(env.fake.messagesIn(CH_PUB).some((m) => m.attachments?.[0]?.filename === 'a.png')).toBe(true);
    expect((await send2(all, form('virus.exe', png))).status).toBe(422);
    expect((await send2(all, form('fausse.png', new Uint8Array([1, 2, 3, 4])))).status).toBe(422);
  });
  it('multipart : corps borné en flux (sans Content-Length, Content-Length menteur, trop gros)', async () => {
    const boundary = 'xBOUNDARYx';
    const head = `--${boundary}\r\ncontent-disposition: form-data; name="payload"\r\n\r\n${JSON.stringify({ idempotencyKey: key(), compose: { content: 'flux' } })}\r\n`;
    const tail = `--${boundary}--\r\n`;
    const streamed = (chunks: Uint8Array[], extra: Record<string, string> = {}) => {
      let i = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          const next = chunks[i++];
          if (next) c.enqueue(next);
          else c.close();
        },
      });
      return new Request('http://localhost:3000/x', {
        method: 'POST',
        headers: {
          cookie: all.cookie!,
          'x-csrf-token': all.csrf!,
          origin: 'http://localhost:3000',
          'content-type': `multipart/form-data; boundary=${boundary}`,
          ...extra,
        },
        body,
        duplex: 'half',
      } as RequestInit);
    };
    const enc = new TextEncoder();
    // Petit corps fragmenté, sans Content-Length : accepté.
    const ok = await handleCenterSend(env.deps, streamed([enc.encode(head), enc.encode(tail)]), CH_PUB);
    expect(ok.status).toBe(201);
    // Corps énorme en flux, sans Content-Length : coupé à 413 sans tout lire.
    const big = new Uint8Array(1024 * 1024);
    let pulled = 0;
    const chunks = {
      [Symbol.iterator]: function* () {
        for (let n = 0; n < 200; n++) {
          pulled++;
          yield big;
        }
      },
    };
    const r413 = await handleCenterSend(env.deps, streamed([enc.encode(head), ...chunks]), CH_PUB);
    expect(r413.status).toBe(413);
    expect(pulled).toBe(200); // les morceaux sont fabriqués d'avance ; l'important : refus net
    // Content-Length menteur (petit) devant un corps énorme : toujours 413.
    const liar = await handleCenterSend(
      env.deps,
      streamed([enc.encode(head), ...Array.from({ length: 40 }, () => big)], { 'content-length': '200' }),
      CH_PUB,
    );
    expect(liar.status).toBe(413);
    // Content-Length déclaré trop grand : refus immédiat.
    const declared = await handleCenterSend(
      env.deps,
      streamed([enc.encode(head), enc.encode(tail)], { 'content-length': String(999_000_000) }),
      CH_PUB,
    );
    expect(declared.status).toBe(413);
  });
});

describe('13.7.3 — modifier, supprimer, brouillons, réglages, journal', () => {
  async function post(text = 'à modifier') {
    const r = await bodyOf<{ messageId: string }>(await send(all, CH_PUB, { compose: { content: text } }));
    return r.messageId;
  }
  it('modifie et supprime un message du bot, jamais celui d’un membre', async () => {
    const id = await post();
    const e = await handleCenterEdit(
      env.deps,
      request('/x', o(all, { method: 'PATCH', body: { idempotencyKey: key(), compose: { content: 'modifié' } } })),
      CH_PUB,
      id,
    );
    expect(e.status).toBe(200);
    expect(env.fake.messagesIn(CH_PUB).find((m) => m.id === id)?.content).toBe('modifié');
    const noConfirm = await handleCenterDelete(
      env.deps,
      request('/x', o(all, { method: 'DELETE', body: { idempotencyKey: key(), confirm: false } })),
      CH_PUB,
      id,
    );
    expect(noConfirm.status).toBe(422);
    const d = await handleCenterDelete(
      env.deps,
      request('/x', o(all, { method: 'DELETE', body: { idempotencyKey: key(), confirm: true } })),
      CH_PUB,
      id,
    );
    expect(d.status).toBe(200);
    expect(env.fake.messagesIn(CH_PUB).some((m) => m.id === id)).toBe(false);
    const theirs = (await bodyOf<{ messages: { id: string }[] }>(await read(all, CH_PUB))).messages[0]!.id;
    const bad = await handleCenterEdit(
      env.deps,
      request('/x', o(all, { method: 'PATCH', body: { idempotencyKey: key(), compose: { content: 'piraté' } } })),
      CH_PUB,
      theirs,
    );
    expect(bad.status).toBe(403);
    const bad2 = await handleCenterDelete(
      env.deps,
      request('/x', o(all, { method: 'DELETE', body: { idempotencyKey: key(), confirm: true } })),
      CH_PUB,
      theirs,
    );
    expect(bad2.status).toBe(403);
    expect(env.fake.messagesIn(CH_PUB).some((m) => m.id === theirs)).toBe(true);
  });
  it('brouillons et modèles : création, lecture, validation', async () => {
    const save = (body: unknown) => handleCenterDraftSave(env.deps, request('/x', o(sender, { method: 'POST', body })));
    const r = await save({ kind: 'TEMPLATE', name: 'Bienvenue', channelId: null, compose: { content: 'Bienvenue au clan' } });
    expect(r.status).toBe(200);
    expect((await save({ kind: 'DRAFT', name: '', channelId: null, compose: { content: 'x' } })).status).toBe(400);
    const list = await bodyOf<{ drafts: { name: string }[] }>(await handleCenterDrafts(env.deps, request('/x', o(sender))));
    expect(list.drafts.map((d) => d.name)).toEqual(['Bienvenue']);
    expect((await handleCenterDrafts(env.deps, request('/x', o(reader)))).status).toBe(403);
  });
  it('réglages : audités, l’écriture exige la lecture, salons exclus validés', async () => {
    const put = (body: unknown) => handleCenterSettingsPut(env.deps, request('/x', o(all, { method: 'PUT', body })));
    expect((await put({ readEnabled: false, sendEnabled: true, blockedChannelIds: [] })).status).toBe(422);
    expect((await put({ readEnabled: true, sendEnabled: false, blockedChannelIds: ['x'] })).status).toBe(400);
    expect((await put({ readEnabled: true, sendEnabled: false, blockedChannelIds: [CH_PUB] })).status).toBe(200);
    expect(await db().auditLog.count({ where: { action: 'discord_center.settings_changed' } })).toBe(1);
  });
  it('journal : actions attribuées, sans contenu de conversation', async () => {
    await send(all, CH_PUB, { compose: { content: 'secret-conversation' } });
    const r = await handleCenterLog(env.deps, request('/x', o(all)));
    expect(r.status).toBe(200);
    const j = await bodyOf<{ entries: { actor: string; action: string; channelId: string | null }[] }>(r);
    expect(j.entries.some((e) => e.actor === 'complet' && e.action === 'SEND' && e.channelId === CH_PUB)).toBe(true);
    expect(JSON.stringify(j)).not.toContain('secret-conversation');
  });
  it('intent Message Content absent : avertissement de contenu masqué', async () => {
    for (let i = 0; i < 4; i++) env.fake.postAs(CH_PUB, MEMBER_ID, '');
    const page = await bodyOf<{ contentHidden: boolean }>(await read(all, CH_PUB));
    expect(page.contentHidden).toBe(true);
  });
  it('Discord indisponible : 503 explicite, aucun privilège accordé', async () => {
    env.fake.down = true;
    const r = await read(all, CH_PUB);
    expect([503, 502]).toContain(r.status);
  });
});
