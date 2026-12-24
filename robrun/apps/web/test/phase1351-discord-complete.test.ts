import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { identity, progression } from '@robrun/core';
import { buildNotice } from '@robrun/core/src/progression/notify';
import { person, seed, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * Phase 13.5.1 — Discord complet : accent, emblème, titre équipé, liens collection/atelier, limites d'embed Discord, classement avec niveau et titre
 * publics, annonces enrichies. Vrais gestionnaires, membres FICTIFS, faux Discord. Avec ZOBBOT_PREVIEW_DUMP=1, la galerie est écrite dans
 * tools/reports/zobbot/identity-messages.json.
 */
const R_FIN = '740000000000000091';
const R_BOARD = '740000000000000092';
let c: Ctx;
const gallery: unknown[] = [];
const entry = (name: string, label: string, body: unknown) => ({
  kind: 'command',
  automation: name,
  group: 'identity',
  groupLabel: 'Identité',
  label,
  style: '',
  styleLabel: '',
  recommended: false,
  body,
});
const db = () => c.env.deps.prisma;
const DAY = 86_400_000;
const uid = async (discordId: string) => (await db().user.findUniqueOrThrow({ where: { discordId } })).id;

interface Msg {
  embeds?: {
    title?: string;
    description?: string;
    color?: number;
    thumbnail?: { url: string };
    fields?: { name: string; value: string }[];
    footer?: { text: string };
  }[];
  components?: { components: { label?: string; url?: string }[] }[];
}
/** Limites documentées de Discord pour un message d'embeds. */
function checkDiscordLimits(m: Msg) {
  let total = 0;
  expect((m.embeds ?? []).length).toBeLessThanOrEqual(10);
  for (const e of m.embeds ?? []) {
    expect((e.title ?? '').length).toBeLessThanOrEqual(256);
    expect((e.description ?? '').length).toBeLessThanOrEqual(4096);
    expect((e.fields ?? []).length).toBeLessThanOrEqual(25);
    total += (e.title ?? '').length + (e.description ?? '').length + (e.footer?.text ?? '').length;
    for (const f of e.fields ?? []) {
      expect(f.name.length).toBeLessThanOrEqual(256);
      expect(f.value.length).toBeLessThanOrEqual(1024);
      total += f.name.length + f.value.length;
    }
  }
  expect(total).toBeLessThanOrEqual(6000);
  for (const row of m.components ?? []) expect(row.components.length).toBeLessThanOrEqual(5);
}

afterAll(() => {
  if (process.env.ZOBBOT_PREVIEW_DUMP !== '1') return;
  const dir = path.resolve(__dirname, '../../../tools/reports/zobbot');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'identity-messages.json'), JSON.stringify(gallery, null, 2));
});

beforeEach(async () => {
  c = await setupCommands();
  for (const [id, perms] of [
    [R_FIN, ['profile.view', 'contributions.view']],
    [R_BOARD, ['profile.view', 'contributions.leaderboard.view']],
  ] as const) {
    c.env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 15);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 15 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  const data = { enabled: true, rankingsEnabled: true, seasonsEnabled: true, countingFrom: new Date(Date.now() - 400 * DAY) };
  await db().progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
});

describe('commandes de progression : identité visible, limites respectées', () => {
  it('accent équipé = couleur de l’embed, emblème en vignette, liens collection et atelier, limites Discord', async () => {
    const p = await person(c, 'joueur', [R_FIN]);
    const id = await uid(p.id);
    await progression.getOverview(db(), { userId: id, canFinance: true });
    await db().xpEvent.create({
      data: {
        userId: id,
        ruleKey: 'manual',
        sourceRef: 'g1',
        points: 2500,
        kind: 'MANUAL',
        occurredAt: new Date(),
        actorDiscordId: '900000000000000001',
        reason: 'Aperçu fictif',
      },
    });
    await db().progressionProfile.update({ where: { userId: id }, data: { xpTotal: 2500, visibility: 'CLAN' } });
    const col = await identity.getCollection(db(), { userId: id, canFinance: true }, new Date());
    const accent = col!.items.find((i) => i.kind === 'accent' && !i.locked && i.equippable && i.id !== 'accent:braise')!;
    await identity.saveIdentity(db(), { userId: id, canFinance: true }, { expectedVersion: 0, accent: accent.id }, new Date());
    const tint = parseInt(accent.tint.slice(1), 16);
    for (const name of ['niveau', 'succes', 'defis', 'titres', 'objectifs']) {
      const last = (await slash(c, name, p.id)).edits.at(-1) as Msg;
      checkDiscordLimits(last);
      if (name !== 'objectifs') expect(last.embeds![0]!.color, name).toBe(tint);
      if (name !== 'objectifs')
        expect(last.embeds![0]!.thumbnail?.url, name).toMatch(/^https:\/\/clan\.example\/icons\/(?:niveau-\d|ecusson-\d+)-128\.webp$/);
      if (name === 'niveau' || name === 'titres') {
        const labels = last.components!.flatMap((r) => r.components.map((b) => b.label));
        expect(labels).toContain(name === 'niveau' ? 'Ma collection' : 'Atelier');
        expect(last.components!.flatMap((r) => r.components.map((b) => b.url)).join(' ')).toContain('/profil/atelier');
      }
      gallery.push(
        entry(name, `/${name} · joueur avec accent équipé`, {
          embeds: last.embeds,
          components: last.components,
          allowed_mentions: { parse: [] },
        }),
      );
    }
  });

  it('/classement : niveau et titre PUBLICS ajoutés, jamais pour un membre privé', async () => {
    const viewer = await person(c, 'direction', [R_BOARD]);
    const open = await person(c, 'ouvert', [R_FIN]);
    const shy = await person(c, 'discret', [R_FIN]);
    for (const [p, vis] of [
      [open, 'CLAN'],
      [shy, 'PRIVATE'],
    ] as const) {
      const id = await uid(p.id);
      await progression.getOverview(db(), { userId: id, canFinance: true });
      await db().xpEvent.create({
        data: { userId: id, ruleKey: 'academy.module', sourceRef: `c-${id}`, points: 400, kind: 'AWARD', occurredAt: new Date() },
      });
      await db().progressionProfile.update({ where: { userId: id }, data: { xpTotal: 400, visibility: vis } });
      await seed(c, p.id, 'CONTRIBUTION', '1000');
    }
    const msg = (await slash(c, 'classement', viewer.id)).edits.at(-1) as Msg;
    checkDiscordLimits(msg);
    const text = msg.embeds![0]!.description ?? '';
    expect(text).toContain('ouvert');
    expect(text).toContain('discret');
    expect(text).toMatch(/ouvert · Niv\. \d+/);
    expect(text).not.toMatch(/discret · Niv\./);
    gallery.push(
      entry('classement', '/classement · niveau et titre publics ajoutés', {
        embeds: msg.embeds,
        components: msg.components ?? [],
        allowed_mentions: { parse: [] },
      }),
    );
  });
});

describe('annonces de progression enrichies', () => {
  it('niveau : accent et emblème du membre ; trophée : coupe selon la rareté ; sans site https, aucune vignette', async () => {
    const p = await person(c, 'fete', [R_FIN]);
    const id = await uid(p.id);
    await progression.getOverview(db(), { userId: id, canFinance: true });
    await db().progressionProfile.update({ where: { userId: id }, data: { visibility: 'CLAN' } });
    await db().xpEvent.create({
      data: { userId: id, ruleKey: 'academy.module', sourceRef: 'n1', points: 600, kind: 'AWARD', occurredAt: new Date() },
    });
    await db().progressionProfile.update({ where: { userId: id }, data: { xpTotal: 600 } });
    const base = { id: 'n1', kind: 'LEVEL_UP', userId: id, ref: 'x', payload: { level: 2 }, attempts: 0 };
    const built = await buildNotice(db(), base, 'https://clan.example');
    expect(built).not.toBeNull();
    {
      const e = built!.embeds[0] as { thumbnail?: { url: string }; color: number };
      expect(e.thumbnail?.url).toMatch(/\/icons\/(?:niveau-\d|ecusson-\d+)-128\.webp$/);
      expect(typeof e.color).toBe('number');
    }
    gallery.push(
      entry('annonce', 'Annonce de niveau (salon du clan)', {
        embeds: built!.embeds,
        components: built!.components,
        allowed_mentions: { parse: [] },
      }),
    );
    const plain = await buildNotice(db(), base, 'http://insecure.example');
    expect(plain).not.toBeNull();
    expect((plain!.embeds[0] as { thumbnail?: unknown }).thumbnail).toBeUndefined();
  });

  it('annonce de niveau : un accent conditionné par le niveau FINANCIER ne colore jamais l’embed (revue de sécurité 13.5.1)', async () => {
    const p = await person(c, 'discret', [R_FIN]);
    const id = await uid(p.id);
    await progression.getOverview(db(), { userId: id, canFinance: true });
    await db().progressionProfile.update({ where: { userId: id }, data: { visibility: 'CLAN' } });
    const ev = (ref: string, ruleKey: string, points: number) =>
      db().xpEvent.create({ data: { userId: id, ruleKey, sourceRef: ref, points, kind: 'AWARD', occurredAt: new Date() } });
    await ev('pub', 'academy.module', 600); // expérience publique : niveau 2
    await ev('fin', 'contribution.validated', 15000); // expérience financière : dépasse le niveau 50
    await db().progressionProfile.update({ where: { userId: id }, data: { xpTotal: 15600 } });
    const gold = identity.OWN_COSMETICS.find((d) => d.id === 'accent:or-ancien')!;
    // Avec le droit financier, le membre peut équiper cet accent (niveau 50 atteint sur l'expérience complète).
    await identity.saveIdentity(db(), { userId: id, canFinance: true }, { expectedVersion: 0, accent: gold.id }, new Date());
    const built = await buildNotice(
      db(),
      { id: 'n2', kind: 'LEVEL_UP', userId: id, ref: 'y', payload: { level: 2 }, attempts: 0 },
      'https://clan.example',
    );
    expect(built).not.toBeNull();
    const color = (built!.embeds[0] as { color: number }).color;
    expect(color).not.toBe(parseInt(String((gold as { tint?: string }).tint ?? '#000000').slice(1), 16));
    const braise = identity.OWN_COSMETICS.find((d) => d.id === 'accent:braise')!;
    expect(color).toBe(parseInt(String((braise as { tint?: string }).tint).slice(1), 16)); // repli sur l’accent par défaut : rien ne trahit le niveau financier
  });
});
