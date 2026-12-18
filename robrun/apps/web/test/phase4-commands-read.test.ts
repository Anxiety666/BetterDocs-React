import { beforeEach, describe, expect, it } from 'vitest';
import {
  DENIAL_MESSAGES,
  formatAmount,
  formatAmountText,
  formatRatioValue,
  formatSignedAmountText,
  ratioText,
  STATUS_LABEL,
} from '@robrun/core';
import * as web from '@/lib/money';
import { handleFinanceLeaderboard } from '@/server/handlers/finance';
import { handleMemberContributions } from '@/server/handlers/contributions';
import { call, json, member, request } from './phase3-helpers';
import { CAPITAINE, OFFICIER, RECRUE, person, seed, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * PHASE 4 — commandes Discord de LECTURE. Faux Discord en mémoire (interactions simulées) + vrai PostgreSQL :
 * rien ici n'a été vérifié avec un vrai serveur Discord.
 */
let c: Ctx;
let alice: { id: string; name: string };
let bob: { id: string; name: string };
let carol: { id: string; name: string };

beforeEach(async () => {
  c = await setupCommands();
  alice = await person(c, 'alice', []);
  bob = await person(c, 'bob', []);
  carol = await person(c, 'carol', []);
  await person(c, 'dave', []); // aucune transaction : non classé
  await seed(c, alice.id, 'CONTRIBUTION', '1000000', 'note-secrete-interne');
  await seed(c, alice.id, 'EXPENSE', '250000');
  await seed(c, bob.id, 'CONTRIBUTION', '500000');
  await seed(c, carol.id, 'EXPENSE', '100000');
});

const denied = (text: string) => text.includes(DENIAL_MESSAGES.forbidden);

describe('matrice des droits : Capitaine, Officier, Recrue (rôles réels) — mêmes permissions que le site', () => {
  const run = async (roles: string[]) => {
    const u = await person(c, `u${roles.length}${roles[0]?.slice(-3) ?? 'x'}`, roles);
    const out: Record<string, boolean> = {};
    for (const [name, opts] of [
      ['profil', { joueur: alice.id }],
      ['classement', {}],
      ['finances', {}],
      ['historique', { joueur: alice.id }],
      ['rapporte', { joueur: alice.id, montant: '10' }],
      ['depense', { joueur: alice.id, montant: '10' }],
      ['site', {}],
      ['aide', {}],
    ] as const) {
      const i = await slash(c, name, u.id, opts);
      out[name] = !denied(i.text);
      expect(i.deferred).toBe(1); // accusé de réception privé, une seule fois
      expect(i.follows).toHaveLength(0); // jamais de message public
    }
    return out;
  };
  const READ = { profil: true, classement: true, finances: true, site: true, aide: true };

  it('Recrue : lecture seule (profil, classement, finances, site, aide) — ni historique, ni écriture', async () => {
    expect(await run([RECRUE])).toEqual({ ...READ, historique: false, rapporte: false, depense: false });
    expect(await c.env.deps.prisma.discordPendingAction.count()).toBe(0);
  });

  it('Capitaine et Officier : toutes les commandes', async () => {
    const all = { ...READ, historique: true, rapporte: true, depense: true };
    expect(await run([CAPITAINE])).toEqual(all);
    expect(await run([OFFICIER])).toEqual(all);
  });

  it('Recrue + Capitaine : les droits s’additionnent (pas de refus global)', async () => {
    expect(await run([RECRUE, CAPITAINE])).toEqual({ ...READ, historique: true, rapporte: true, depense: true });
  });

  it('membre sans rôle financier : uniquement /site et /aide', async () => {
    expect(await run([])).toEqual({
      profil: false,
      classement: false,
      finances: false,
      historique: false,
      rapporte: false,
      depense: false,
      site: true,
      aide: true,
    });
  });

  it('/aide ne liste que les commandes accessibles et indique combien sont masquées', async () => {
    const recrue = await person(c, 'recrue', [RECRUE]);
    const h = await slash(c, 'aide', recrue.id);
    for (const shown of ['/profil', '/classement', '/finances', '/site', '/aide']) expect(h.text).toContain(`\`${shown}`);
    // Phase 5 : /banque, /recette et /decaissement s'ajoutent aux commandes masquées tant que les droits treasury.* ne sont pas accordés.
    for (const hidden of [
      '/rapporte',
      '/depense',
      '/historique',
      '/banque',
      '/recette',
      '/decaissement',
      '/serveurs',
      '/wipe',
      '/joueurs',
      '/actualites',
    ])
      expect(h.text).not.toContain(`\`${hidden}`);
    // Phase 10 : les 4 commandes de renseignements exigent `intel.view`, jamais accordée automatiquement.
    expect(h.text).toContain('34 autres commandes');
    const cap = await person(c, 'cap', [CAPITAINE]);
    const all = await slash(c, 'aide', cap.id);
    for (const name of ['profil', 'rapporte', 'depense', 'classement', 'finances', 'historique', 'site', 'aide'])
      expect(all.text).toContain(`\`/${name}`);
    // Sans droits de trésorerie (accordés seulement après confirmation explicite), les 3 commandes de la phase 5 restent masquées.
    expect(all.text).toContain('26 autres commandes');
    for (const name of ['banque', 'recette', 'decaissement']) expect(all.text).not.toContain(`\`/${name}`);
  });

  it('l’administrateur principal a tous les droits ; un rôle retiré sur Discord prend effet (écriture : immédiatement, lecture : ≤ 10 s)', async () => {
    c.env.fake.addMember({ id: c.cmd.ownerDiscordId, username: 'fondateur', roles: [] });
    expect(denied((await slash(c, 'historique', c.cmd.ownerDiscordId, { joueur: alice.id })).text)).toBe(false);

    const cap = await person(c, 'cap2', [CAPITAINE]);
    expect(denied((await slash(c, 'classement', cap.id)).text)).toBe(false);
    c.env.fake.members.get(cap.id)!.roles = []; // retiré sur Discord
    // Lecture sensible : la copie en cache (< 10 s) est encore acceptée ; au-delà, Discord est revérifié.
    c.env.advance(11_000);
    expect(denied((await slash(c, 'classement', cap.id)).text)).toBe(true);
    // Écriture : revérification EN DIRECT, sans attendre.
    const cap2 = await person(c, 'cap3', [CAPITAINE]);
    c.env.fake.members.get(cap2.id)!.roles = [];
    expect(denied((await slash(c, 'rapporte', cap2.id, { joueur: alice.id, montant: '10' })).text)).toBe(true);
    expect(await c.env.deps.prisma.discordPendingAction.count()).toBe(0);
  });

  it('Discord injoignable : aucune donnée sensible périmée n’est servie, aucune écriture', async () => {
    const cap = await person(c, 'cap4', [CAPITAINE]);
    c.env.advance(11_000);
    c.env.fake.down = true;
    for (const [name, opts] of [
      ['profil', { joueur: alice.id }],
      ['classement', {}],
      ['rapporte', { joueur: alice.id, montant: '10' }],
    ] as const) {
      const i = await slash(c, name, cap.id, opts);
      expect(i.text).toContain(DENIAL_MESSAGES.unverifiable);
      expect(i.text).not.toContain('alice');
    }
    c.env.fake.down = false;
  });

  it('utilisateur parti du serveur ou inconnu : refusé', async () => {
    const gone = await person(c, 'parti', [CAPITAINE], { inGuild: false });
    c.env.advance(11_000);
    expect((await slash(c, 'finances', gone.id)).text).toContain(DENIAL_MESSAGES.not_member);
    expect((await slash(c, 'aide', '830999999999999999')).text).toContain(DENIAL_MESSAGES.not_member);
  });

  it('commande désactivée : refus explicite, même pour l’administrateur principal', async () => {
    await c.env.deps.prisma.discordCommandSetting.create({ data: { command: 'classement', enabled: false } });
    const cap = await person(c, 'cap5', [CAPITAINE]);
    expect((await slash(c, 'classement', cap.id)).text).toContain(DENIAL_MESSAGES.disabled);
    c.env.fake.addMember({ id: c.cmd.ownerDiscordId, username: 'fondateur', roles: [] });
    expect((await slash(c, 'classement', c.cmd.ownerDiscordId)).text).toContain(DENIAL_MESSAGES.disabled);
    expect(denied((await slash(c, 'finances', cap.id)).text)).toBe(false); // les autres restent actives
  });

  it('mauvais serveur et commande inconnue : refus privés', async () => {
    const cap = await person(c, 'cap6', [CAPITAINE]);
    const wrong = await slash(c, 'finances', cap.id);
    expect(wrong.edits).toHaveLength(1);
    const i = new (await import('./phase4-helpers')).FakeSlash('finances', cap.id);
    i.guildId = '999999999999999999';
    await (await import('../../bot/src/commands/handler')).handleCommandInteraction(c.cmd, i);
    expect(i.text).toContain('serveur du clan');
    expect((await slash(c, 'inconnue', cap.id)).text).toContain('Commande inconnue');
  });

  it('limitation de débit par utilisateur (30 lectures par minute)', async () => {
    const rec = await person(c, 'rapide', [RECRUE]);
    let last = '';
    for (let n = 0; n < 31; n++) last = (await slash(c, 'aide', rec.id)).text;
    expect(last).toContain('trop souvent');
  });
});

describe('contenu : mêmes chiffres que le site', () => {
  it('/profil = fiche du site (rapporté, dépensé, net, ratio, statut)', async () => {
    const cap = await member(c.env, 'capweb', [CAPITAINE]);
    const id = (await c.env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: alice.id } })).id;
    const api = await json<{
      summary: { finance: { earned: string; spent: string; net: string; ratio: string; ratioKind: 'finite'; status: 'profitable' } };
    }>(await handleMemberContributions(c.env.deps, request(`/api/contributions/members/${id}`, call(cap.session)), id));
    const f = api.summary.finance;
    const capDiscord = await person(c, 'capdiscord', [CAPITAINE]);
    const i = await slash(c, 'profil', capDiscord.id, { joueur: alice.id });
    const fields = Object.fromEntries((i.last.embeds[0]!.fields ?? []).map((x) => [x.name, x.value]));
    expect(fields['Argent rapporté']).toContain(formatAmountText(f.earned));
    expect(fields['Argent dépensé']).toContain(formatAmountText(f.spent));
    expect(fields['Bénéfice net']).toBe(formatSignedAmountText(f.net));
    expect(fields['Ratio de rentabilité']).toBe(ratioText(f.ratioKind, f.ratio));
    expect(fields.Statut).toBe(STATUS_LABEL[f.status]);
    expect(fields['Argent rapporté']).toContain(formatAmount('1000000'));
    expect(fields['Bénéfice net']).toBe(`+${formatAmountText('750000')}`);
    expect(fields['Ratio de rentabilité']).toBe('4,00');
  });

  it('/profil sans joueur = soi-même ; bot ou inconnu = message clair', async () => {
    const rec = await person(c, 'recrue-moi', [RECRUE]);
    expect((await slash(c, 'profil', rec.id)).text).toContain('recrue-moi');
    expect((await slash(c, 'profil', rec.id, { joueur: { id: '830000000000000001', bot: true } })).text).toContain('bots');
    expect((await slash(c, 'profil', rec.id, { joueur: '830999999999999998' })).text).toContain('introuvable');
  });

  it('la Recrue ne voit AUCUNE donnée d’administration ni commentaire interne (profil, classement, finances)', async () => {
    const rec = await person(c, 'recrue2', [RECRUE]);
    for (const [name, opts] of [
      ['profil', { joueur: alice.id }],
      ['classement', {}],
      ['finances', {}],
    ] as const) {
      const t = (await slash(c, name, rec.id, opts)).text;
      expect(t).not.toContain('note-secrete-interne');
      expect(t).not.toContain('Seed'); // auteur de l'enregistrement
      expect(t).not.toContain('commentaire');
    }
  });

  it('/classement : même ordre que l’API du site (rentabilité), non classés comptés à part', async () => {
    const cap = await member(c.env, 'capweb2', [CAPITAINE]);
    const rec = await person(c, 'recrue3', [RECRUE]);
    const api = await json<{ entries: { displayName: string }[]; unclassified: { total: number } }>(
      await handleFinanceLeaderboard(c.env.deps, request('/api/finance/leaderboard', call(cap.session))),
    );
    const i = await slash(c, 'classement', rec.id);
    const e = i.last.embeds[0]!;
    const order = [...(e.description ?? '').matchAll(/\*\*(\d+)\.\*\* (?:[🥇🥈🥉] )?(\S+)/gu)].map((m) => m[2]);
    expect(order).toEqual(api.entries.map((x) => x.displayName));
    expect(order[0]).toBe('bob'); // ratio infini d'abord
    expect(e.fields!.find((f) => f.name === 'Non classés')!.value).toBe(String(api.unclassified.total));
  });

  it('/classement : critères et périodes acceptés, valeurs inconnues ramenées aux défauts, page bornée', async () => {
    const rec = await person(c, 'recrue4', [RECRUE]);
    for (const tri of ['ratio', 'net', 'earned', 'spent', 'count'])
      expect((await slash(c, 'classement', rec.id, { tri })).text).toContain('Classement');
    expect((await slash(c, 'classement', rec.id, { tri: 'DROP TABLE', periode: 'jamais', page: 99999 })).text).toContain('Classement');
    expect((await slash(c, 'classement', rec.id, { periode: 'today' })).text).toContain('Aujourd’hui');
  });

  it('/finances : bilan du clan ; classements seulement avec la permission correspondante', async () => {
    const rec = await person(c, 'recrue5', [RECRUE]);
    const i = await slash(c, 'finances', rec.id);
    const t = i.last.embeds[0]!;
    expect(t.description).toContain('pas');
    const f = Object.fromEntries(t.fields!.map((x) => [x.name, x.value]));
    expect(f['Argent rapporté']).toContain(formatAmount('1500000'));
    expect(f['Argent dépensé']).toContain(formatAmount('350000'));
    expect(f['Bénéfice net']).toBe(`+${formatAmountText('1150000')}`);
    expect(f['Meilleurs contributeurs']).toContain('alice');
    // Rôle limité à contributions.view : le bilan sans classements.
    const owner = c.env.deps.prisma;
    await owner.discordRole.create({ data: { id: '730000000000000001', name: 'Vue', position: 3 } });
    await owner.rolePermission.create({ data: { roleId: '730000000000000001', permission: 'contributions.view' } });
    c.env.fake.addRole('730000000000000001', 'Vue', 3);
    const v = await person(c, 'vue', ['730000000000000001']);
    const only = await slash(c, 'finances', v.id);
    expect(only.text).not.toContain('Meilleurs contributeurs');
    expect(only.text).toContain('Argent rapporté');
  });

  it('/historique : détail (type, montant, auteur, commentaire, annulation) réservé à history.view', async () => {
    const cap = await person(c, 'cap7', [CAPITAINE]);
    const i = await slash(c, 'historique', cap.id, { joueur: alice.id });
    expect(i.text).toContain('note-secrete-interne');
    expect(i.text).toContain('Rapporté');
    expect(i.text).toContain('Dépensé');
    expect(i.text).toContain(formatAmountText('1000000'));
    const filtered = await slash(c, 'historique', cap.id, { joueur: alice.id, type: 'EXPENSE' });
    expect(filtered.text).not.toContain('note-secrete-interne');
    expect((await slash(c, 'historique', cap.id, { joueur: '830999999999999997' })).text).toContain('introuvable');
    expect((await slash(c, 'historique', cap.id)).text).toContain('Indiquez un joueur');
  });

  it('/historique montre une transaction annulée et corrigée comme sur le site', async () => {
    const cap = await person(c, 'cap8', [CAPITAINE]);
    const tx = await seed(c, bob.id, 'CONTRIBUTION', '42');
    const { cancelContribution } = await import('@robrun/core');
    await cancelContribution(c.env.deps.prisma, {
      actor: { discordId: cap.id, username: 'cap8' },
      contributionId: tx.id,
      expectedVersion: tx.version,
      reason: 'erreur de saisie',
      now: c.env.deps.now(),
    });
    const t = (await slash(c, 'historique', cap.id, { joueur: bob.id })).text;
    expect(t).toContain('annulée');
    expect(t).toContain('dont 1 annulée');
  });

  it('/site : lien et bouton ; lien non configuré = message explicite ; accès au site indiqué', async () => {
    const plain = await person(c, 'sansdroit', []);
    const i = await slash(c, 'site', plain.id);
    expect(i.text).toContain('https://clan.example');
    expect(i.last.components[0]!.components[0]).toMatchObject({ style: 5, url: 'https://clan.example' });
    expect(i.text).toContain('pas encore accès');
    const cap = await person(c, 'cap9', [CAPITAINE]);
    expect((await slash(c, 'site', cap.id)).text).not.toContain('pas encore accès');
    const none = await setupCommands({ siteUrl: null });
    const p2 = await person(none, 'x', []);
    expect((await slash(none, 'site', p2.id)).text).toContain('SITE_URL');
  });
});

describe('présentation : embeds valides pour Discord, texte neutralisé, montants exacts', () => {
  it('les limites de l’API Discord sont respectées même avec des noms et commentaires extrêmes', async () => {
    const cap = await person(c, 'cap10', [CAPITAINE]);
    for (let n = 0; n < 12; n++) {
      const p = await person(c, `${'N'.repeat(30)}${n}`, []);
      await seed(c, p.id, 'CONTRIBUTION', String(1000 + n), 'x'.repeat(300));
    }
    for (const [name, opts] of [
      ['classement', {}],
      ['finances', {}],
      ['historique', { joueur: alice.id }],
      ['profil', { joueur: alice.id }],
    ] as const) {
      const e = (await slash(c, name, cap.id, opts)).last.embeds[0]!;
      expect((e.title ?? '').length).toBeLessThanOrEqual(256);
      expect((e.description ?? '').length).toBeLessThanOrEqual(4096);
      for (const f of e.fields ?? []) {
        expect(f.name.length).toBeLessThanOrEqual(256);
        expect(f.value.length).toBeLessThanOrEqual(1024);
        expect(f.value.length).toBeGreaterThan(0);
      }
      const total =
        (e.title ?? '').length + (e.description ?? '').length + (e.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0);
      expect(total).toBeLessThanOrEqual(6000);
      expect((e.fields ?? []).length).toBeLessThanOrEqual(25);
    }
  });

  it('Markdown et mentions d’un pseudo sont neutralisés (aucun @everyone, aucun lien actif) et les mentions sont désactivées', async () => {
    const evil = await person(c, '@everyone [piège](https://evil.example) **gras**', []);
    await seed(c, evil.id, 'CONTRIBUTION', '5');
    const cap = await person(c, 'cap11', [CAPITAINE]);
    const i = await slash(c, 'classement', cap.id);
    expect(i.text).not.toMatch(/@everyone/);
    expect(i.text).not.toContain('](https://evil.example)');
    expect(i.last.allowedMentions).toEqual({ parse: [] });
  });

  it('montants exacts sans flottant, au plafond (1 000 000 000 000 000) comme sur le site', async () => {
    const big = await person(c, 'riche', []);
    await seed(c, big.id, 'CONTRIBUTION', '1000000000000000');
    await seed(c, big.id, 'CONTRIBUTION', '1000000000000000');
    const cap = await person(c, 'cap12', [CAPITAINE]);
    const f = Object.fromEntries(
      (await slash(c, 'profil', cap.id, { joueur: big.id })).last.embeds[0]!.fields!.map((x) => [x.name, x.value]),
    );
    expect(f['Argent rapporté']).toContain(formatAmountText('2000000000000000'));
  });

  it('le formatage du bot (core) est identique à celui du site (apps/web/src/lib/money.ts)', () => {
    const amounts = ['0', '7', '999', '1000', '1234567', '1000000000000000', '', 'abc', '-5', null, undefined] as const;
    for (const a of amounts) {
      expect(formatAmount(a)).toBe(web.formatAmount(a));
      expect(formatAmountText(a)).toBe(web.formatAmountText(a));
    }
    for (const r of ['2.5000', '10.0000', '0.3333', '1234.5600', 'x', null]) expect(formatRatioValue(r)).toBe(web.formatRatioValue(r));
    expect(STATUS_LABEL).toEqual(web.STATUS_LABEL);
    for (const v of ['0', '5', '-5', '-1200', '1200']) {
      const s = web.splitSigned(v)!;
      const expected = s.sign === '' ? '0 pièces' : `${s.sign === '-' ? '−' : '+'}${web.formatAmount(s.abs)} pièces`;
      expect(formatSignedAmountText(v)).toBe(expected);
    }
  });
});
