import { beforeEach, describe, expect, it } from 'vitest';
import { DENIAL_MESSAGES, AUTHORITY_MESSAGES, CONFIRMATION_TTL_MS, formatAmountText, purgePendingActions } from '@robrun/core';
import { handleMemberContributions } from '@/server/handlers/contributions';
import { handleButtonInteraction, handleCommandInteraction } from '../../bot/src/commands/handler';
import { call, json, member, request } from './phase3-helpers';
import { CAPITAINE, FakeButton, FakeSlash, OFFICIER, RECRUE, click, person, seed, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * PHASE 4 — commandes Discord d'ÉCRITURE (/rapporte, /depense) : confirmation, anti-doublon, hiérarchie en direct, audit.
 * Faux Discord en mémoire (interactions simulées) + vrai PostgreSQL : rien ici n'a été vérifié avec un vrai serveur Discord.
 */
let c: Ctx;
let cap: { id: string; name: string };
let alice: { id: string; name: string };

beforeEach(async () => {
  c = await setupCommands();
  cap = await person(c, 'capitaine', [CAPITAINE]);
  alice = await person(c, 'alice', []);
});

const prisma = () => c.env.deps.prisma;
const written = (by = cap.id) => prisma().contribution.count({ where: { recordedByDiscordId: by } });
const pendings = () => prisma().discordPendingAction.count();
const audits = (action: string) => prisma().auditLog.findMany({ where: { action }, orderBy: { id: 'asc' } });

async function preview(name: 'rapporte' | 'depense' = 'rapporte', opts: Record<string, string> = {}, by = cap.id) {
  return slash(c, name, by, { joueur: alice.id, montant: '25000', ...opts });
}

describe('confirmation obligatoire avant toute écriture', () => {
  it('/rapporte affiche un récapitulatif avec Confirmer/Annuler et n’écrit RIEN', async () => {
    const i = await preview('rapporte', { commentaire: 'raid de samedi' });
    expect(i.deferred).toBe(1);
    expect(i.follows).toHaveLength(0);
    const e = i.last.embeds[0]!;
    expect(e.title).toContain('Confirmer');
    expect(i.text).toContain('alice');
    expect(i.text).toContain(formatAmountText('25000'));
    expect(i.text).toContain('raid de samedi');
    expect(i.text).toContain('Rien n’est enregistré tant que vous n’avez pas confirmé');
    expect(i.button('ok')).toBeDefined();
    expect(i.button('no')).toBeDefined();
    expect(i.button('ok')!.length).toBeLessThanOrEqual(100);
    expect(await written()).toBe(0);
    expect(await pendings()).toBe(1);
  });

  it('confirmer enregistre UNE transaction exacte, attribuée à l’auteur, auditée « via discord », boutons retirés', async () => {
    const i = await preview('rapporte', { montant: '25 000', commentaire: 'raid' });
    const b = await click(c, i.button('ok'), cap.id);
    expect(b.deferred).toBe(1);
    expect(b.edits.at(-1)!.components).toEqual([]);
    expect(b.text).toContain('Argent rapporté enregistré');
    const rows = await prisma().contribution.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      memberDiscordId: alice.id,
      kind: 'CONTRIBUTION',
      status: 'ACTIVE',
      comment: 'raid',
      recordedByDiscordId: cap.id,
      idempotencyKey: `dc-${i.id}`,
    });
    expect(rows[0]!.amount.toFixed(0)).toBe('25000');
    expect(rows[0]!.originalAmount.toFixed(0)).toBe('25000');
    const [log] = await audits('contribution.created');
    expect(log).toMatchObject({
      actorDiscordId: cap.id,
      targetId: alice.id,
      details: { contributionId: rows[0]!.id, kind: 'CONTRIBUTION', via: 'discord' },
    });
    expect(JSON.stringify(log!.details)).not.toContain('25000'); // identifiants uniquement, comme sur le site
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('confirmed');
  });

  it('/depense enregistre de l’argent DÉPENSÉ ; le bénéfice net suit comme sur le site', async () => {
    await seed(c, alice.id, 'CONTRIBUTION', '100000');
    const i = await preview('depense', { montant: '40000' });
    await click(c, i.button('ok'), cap.id);
    const row = await prisma().contribution.findFirstOrThrow({ where: { recordedByDiscordId: cap.id } });
    expect(row.kind).toBe('EXPENSE');
    const profile = await slash(c, 'profil', cap.id, { joueur: alice.id });
    expect(profile.text).toContain(`+${formatAmountText('60000')}`);
  });

  it('la transaction créée depuis Discord est la même ligne que celle du site (même base, même historique)', async () => {
    const i = await preview('rapporte');
    await click(c, i.button('ok'), cap.id);
    const web = await member(c.env, 'capweb', [CAPITAINE]);
    const id = (await prisma().user.findUniqueOrThrow({ where: { discordId: alice.id } })).id;
    const body = await json<{
      history: { items: { amount: string; recordedBy: string; kind: string }[] };
      summary: { finance: { earned: string } };
    }>(await handleMemberContributions(c.env.deps, request(`/api/contributions/members/${id}`, call(web.session)), id));
    expect(body.history.items).toHaveLength(1);
    expect(body.history.items[0]).toMatchObject({ amount: '25000', recordedBy: 'capitaine', kind: 'CONTRIBUTION' });
    expect(body.summary.finance.earned).toBe('25000');
  });

  it('annuler n’écrit rien ; confirmer ensuite est refusé', async () => {
    const i = await preview();
    const no = await click(c, i.button('no'), cap.id);
    expect(no.text).toContain('annulée');
    expect(await written()).toBe(0);
    const late = await click(c, i.button('ok'), cap.id);
    expect(late.text).toContain('annulée');
    expect(await written()).toBe(0);
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('cancelled');
  });

  it('une confirmation expire après 2 minutes : rien n’est écrit', async () => {
    const i = await preview();
    c.env.advance(CONFIRMATION_TTL_MS + 1_000);
    const b = await click(c, i.button('ok'), cap.id);
    expect(b.text).toContain('expiré');
    expect(await written()).toBe(0);
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('expired');
    expect((await click(c, i.button('ok'), cap.id)).text).toContain('expiré'); // rejeu : toujours refusé
  });
});

describe('anti-doublon', () => {
  it('5 clics simultanés sur Confirmer = UNE seule ligne', async () => {
    const i = await preview();
    const clicks = await Promise.all(Array.from({ length: 5 }, () => click(c, i.button('ok'), cap.id)));
    expect(await written()).toBe(1);
    expect(await prisma().auditLog.count({ where: { action: 'contribution.created' } })).toBe(1);
    const texts = clicks.map((b) => b.text);
    expect(texts.filter((t) => t.includes('enregistré')).length).toBe(5); // tous voient un succès…
    expect(texts.filter((t) => t.includes('Déjà enregistré')).length).toBeGreaterThanOrEqual(1); // …mais un seul a écrit
  });

  it('rejouer Confirmer après coup n’écrit rien de plus et le dit', async () => {
    const i = await preview();
    await click(c, i.button('ok'), cap.id);
    const again = await click(c, i.button('ok'), cap.id);
    expect(again.text).toContain('Déjà enregistré');
    expect(again.text).toContain('rien n’a été écrit une seconde fois');
    expect(await written()).toBe(1);
  });

  it('deux commandes identiques = deux demandes distinctes, chacune confirmée séparément (jamais fusionnées en silence)', async () => {
    const a = await preview();
    const b = await preview();
    expect(a.id).not.toBe(b.id);
    await click(c, a.button('ok'), cap.id);
    expect(await written()).toBe(1);
    await click(c, b.button('ok'), cap.id);
    expect(await written()).toBe(2);
  });

  it('reprise après interruption : demande confirmée sans transaction → un nouveau clic termine l’enregistrement UNE fois', async () => {
    const i = await preview();
    await prisma().discordPendingAction.update({ where: { id: i.id }, data: { status: 'confirmed' } }); // le bot s'est arrêté juste après la réservation
    await Promise.all([click(c, i.button('ok'), cap.id), click(c, i.button('ok'), cap.id)]);
    expect(await written()).toBe(1);
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).contributionId).not.toBeNull();
  });
});

describe('qui peut confirmer — droits revérifiés au moment de confirmer', () => {
  it('un autre utilisateur ne peut ni confirmer ni annuler, et n’altère pas le message de l’auteur', async () => {
    const i = await preview();
    const intruder = await person(c, 'intrus', [OFFICIER]);
    const ok = await click(c, i.button('ok'), intruder.id);
    expect(ok.edits).toHaveLength(0);
    expect(ok.privates.at(-1)!.embeds[0]!.description).toContain('Seul l’auteur');
    const no = await click(c, i.button('no'), intruder.id);
    expect(no.edits).toHaveLength(0);
    expect(await written(intruder.id)).toBe(0);
    expect(await written()).toBe(0);
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('pending');
    expect((await click(c, i.button('ok'), cap.id)).text).toContain('enregistré'); // l'auteur peut toujours confirmer
  });

  it('rôle retiré entre l’aperçu et la confirmation : refus, rien n’est écrit', async () => {
    const i = await preview();
    c.env.fake.members.get(cap.id)!.roles = [];
    const b = await click(c, i.button('ok'), cap.id);
    expect(b.text).toContain(DENIAL_MESSAGES.forbidden);
    expect(await written()).toBe(0);
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('refused');
  });

  it('commande désactivée entre l’aperçu et la confirmation : refus', async () => {
    const i = await preview();
    await prisma().discordCommandSetting.create({ data: { command: 'rapporte', enabled: false } });
    expect((await click(c, i.button('ok'), cap.id)).text).toContain(DENIAL_MESSAGES.disabled);
    expect(await written()).toBe(0);
  });

  it('cible promue entre l’aperçu et la confirmation : hiérarchie revérifiée EN DIRECT, refus audité', async () => {
    const i = await preview();
    c.env.fake.members.get(alice.id)!.roles = [OFFICIER]; // promue Officier sur Discord (la base ne le sait pas encore)
    const b = await click(c, i.button('ok'), cap.id);
    expect(b.text).toContain(AUTHORITY_MESSAGES.hierarchy);
    expect(await written()).toBe(0);
    const [log] = await audits('contribution.hierarchy_blocked');
    expect(log).toMatchObject({ actorDiscordId: cap.id, targetId: alice.id, details: { attempted: 'create', via: 'discord' } });
  });

  it('cible partie du serveur entre l’aperçu et la confirmation : refus', async () => {
    const i = await preview();
    await prisma().user.update({ where: { discordId: alice.id }, data: { inGuild: false } });
    expect((await click(c, i.button('ok'), cap.id)).text).toContain('quitté le serveur');
    expect(await written()).toBe(0);
  });

  it('Discord injoignable au moment de confirmer : aucune écriture ; la demande reste valable et fonctionne au retour', async () => {
    const i = await preview();
    c.env.advance(11_000);
    c.env.fake.down = true;
    const b = await click(c, i.button('ok'), cap.id);
    expect(b.text).toMatch(/ne peuvent pas être vérifiés|ne peut pas être vérifiée/);
    expect(await written()).toBe(0);
    expect((await prisma().discordPendingAction.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('pending');
    c.env.fake.down = false;
    c.env.advance(5_000);
    expect((await click(c, i.button('ok'), cap.id)).text).toContain('enregistré');
    expect(await written()).toBe(1);
  });
});

describe('hiérarchie — mêmes règles que le site (rang strictement inférieur, jamais soi-même)', () => {
  it('Capitaine → Officier (rang supérieur) : refusé dès la commande, aucune demande créée, refus audité', async () => {
    const boss = await person(c, 'officier', [OFFICIER]);
    const j = await slash(c, 'rapporte', cap.id, { joueur: boss.id, montant: '10' });
    expect(j.text).toContain(AUTHORITY_MESSAGES.hierarchy);
    expect(j.button('ok')).toBeUndefined();
    expect(await pendings()).toBe(0);
    expect((await audits('contribution.hierarchy_blocked')).length).toBe(1);
  });

  it('Capitaine → Capitaine (rang égal) et Capitaine → soi-même : refusés ; le refus « soi-même » est audité à part', async () => {
    const peer = await person(c, 'capitaine2', [CAPITAINE]);
    expect((await slash(c, 'depense', cap.id, { joueur: peer.id, montant: '10' })).text).toContain(AUTHORITY_MESSAGES.hierarchy);
    expect((await slash(c, 'rapporte', cap.id, { joueur: cap.id, montant: '10' })).text).toContain(AUTHORITY_MESSAGES.self);
    expect(await pendings()).toBe(0);
    expect((await audits('contribution.hierarchy_blocked')).length).toBe(1);
    expect((await audits('contribution.self_blocked')).length).toBe(1);
  });

  it('Officier → Capitaine (rang inférieur) : autorisé ; l’administrateur principal est hors hiérarchie (y compris sur lui-même)', async () => {
    const off = await person(c, 'off', [OFFICIER]);
    const i = await slash(c, 'rapporte', off.id, { joueur: cap.id, montant: '10' });
    await click(c, i.button('ok'), off.id);
    expect(await written(off.id)).toBe(1);
    c.env.fake.addMember({ id: c.cmd.ownerDiscordId, username: 'fondateur', roles: [] });
    await prisma().user.create({
      data: { discordId: c.cmd.ownerDiscordId, username: 'fondateur', inGuild: true, rolesVerifiedAt: c.env.deps.now() },
    });
    const me = await slash(c, 'rapporte', c.cmd.ownerDiscordId, { joueur: c.cmd.ownerDiscordId, montant: '10' });
    await click(c, me.button('ok'), c.cmd.ownerDiscordId);
    expect(await written(c.cmd.ownerDiscordId)).toBe(1);
  });

  it('Discord injoignable : la hiérarchie ne peut pas être vérifiée → refus, rien d’écrit', async () => {
    c.env.fake.down = true;
    const i = await preview();
    expect(i.text).toMatch(/ne peuvent pas être vérifiés|ne peut pas être vérifiée/);
    expect(await pendings()).toBe(0);
  });
});

describe('validation des saisies (mêmes règles que le site)', () => {
  it.each(['abc', '0', '-5', '1.5', '1,5', '1e3', '١٢٣', '', '   ', '1000000000000001', '12345678901234567890', '0x10', '+5'])(
    'montant « %s » refusé, rien n’est créé',
    async (montant) => {
      const i = await preview('rapporte', { montant });
      expect(i.text).toContain('Informations invalides');
      expect(i.button('ok')).toBeUndefined();
      expect(await pendings()).toBe(0);
      expect(await prisma().contribution.count()).toBe(0);
    },
  );

  it('montants valides : espaces de groupement tolérés, plafond exact accepté', async () => {
    for (const [saisie, exact] of [
      ['25 000', '25000'],
      ['1', '1'],
      ['1000000000000000', '1000000000000000'],
    ] as const) {
      const i = await preview('rapporte', { montant: saisie });
      await click(c, i.button('ok'), cap.id);
      expect((await prisma().contribution.findFirstOrThrow({ where: { idempotencyKey: `dc-${i.id}` } })).amount.toFixed(0)).toBe(exact);
    }
  });

  it('commentaire trop long ou contenant des caractères interdits : refusé', async () => {
    expect((await preview('rapporte', { commentaire: 'x'.repeat(301) })).text).toContain('Informations invalides');
    expect((await preview('rapporte', { commentaire: 'mauvais\u0000texte' })).text).toContain('Informations invalides');
    expect(await pendings()).toBe(0);
  });

  it('joueur absent, bot, inconnu ou parti : refus clairs', async () => {
    expect((await slash(c, 'rapporte', cap.id, { montant: '10' })).text).toContain('Indiquez un joueur');
    expect((await slash(c, 'rapporte', cap.id, { joueur: { id: alice.id, bot: true }, montant: '10' })).text).toContain(
      'Indiquez un joueur',
    );
    expect((await slash(c, 'rapporte', cap.id, { joueur: '830999999999999990', montant: '10' })).text).toContain('introuvable');
    const gone = await person(c, 'parti', [], { inGuild: false });
    expect((await slash(c, 'rapporte', cap.id, { joueur: gone.id, montant: '10' })).text).toContain('quitté le serveur');
    expect(await pendings()).toBe(0);
  });

  it('le texte saisi est conservé tel quel en base (aucune interprétation) et neutralisé à l’affichage', async () => {
    const i = await preview('rapporte', { commentaire: '@everyone **gras** <script>' });
    expect(i.text).not.toMatch(/@everyone/);
    await click(c, i.button('ok'), cap.id);
    expect((await prisma().contribution.findFirstOrThrow()).comment).toBe('@everyone **gras** <script>');
  });
});

describe('limites et robustesse', () => {
  it('au plus 15 écritures demandées par minute et par utilisateur', async () => {
    let last = '';
    for (let n = 0; n < 16; n++) last = (await preview()).text;
    expect(last).toContain('trop souvent');
    expect(await pendings()).toBe(15);
  });

  it('boutons : identifiants invalides ignorés (aucune réponse), autre serveur refusé', async () => {
    for (const customId of ['rr:ok:abc', 'rr:zz:123456789012345678', 'autre:ok:123456789012345678', 'rr:ok', '']) {
      const b = new FakeButton(customId, cap.id);
      await handleButtonInteraction(c.cmd, b);
      expect(b.deferred).toBe(0);
      expect(b.edits).toHaveLength(0);
    }
    const i = await preview();
    const b = new FakeButton(i.button('ok')!, cap.id);
    b.guildId = '999999999999999999';
    await handleButtonInteraction(c.cmd, b);
    expect(b.text).toContain('serveur du clan');
    expect(await written()).toBe(0);
    const unknown = await click(c, 'rr:ok:123456789012345678', cap.id);
    expect(unknown.text).toContain('introuvable');
  });

  it('erreur interne : message générique privé, aucun détail technique, rien d’écrit', async () => {
    const broken = new Proxy(c.cmd.prisma, {
      get(target, prop, receiver) {
        if (prop === 'discordPendingAction') throw new Error('boom postgresql://secret@db/robrun');
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });
    const i = new FakeSlash('rapporte', cap.id, { joueur: alice.id, montant: '10' });
    await handleCommandInteraction({ ...c.cmd, prisma: broken }, i);
    expect(i.text).toContain('Une erreur est survenue');
    expect(i.text).not.toContain('boom');
    expect(i.text).not.toContain('postgresql');
    expect(i.follows).toHaveLength(0);
    expect(await written()).toBe(0);
  });

  it('interaction expirée avant l’accusé de réception : aucune action', async () => {
    const i = new FakeSlash('rapporte', cap.id, { joueur: alice.id, montant: '10' });
    i.deferReply = () => Promise.reject(new Error('Unknown interaction'));
    await handleCommandInteraction(c.cmd, i);
    expect(i.edits).toHaveLength(0);
    expect(await pendings()).toBe(0);
  });

  it('l’entretien supprime les demandes anciennes mais JAMAIS une transaction', async () => {
    const i = await preview();
    await click(c, i.button('ok'), cap.id);
    await preview();
    c.env.advance(8 * 24 * 3_600_000);
    expect(await purgePendingActions(c.cmd)).toBe(2);
    expect(await written()).toBe(1);
  });

  it('la Recrue n’écrit jamais : ni via la commande, ni en tentant de confirmer la demande d’un Capitaine', async () => {
    const rec = await person(c, 'recrue', [RECRUE]);
    expect((await slash(c, 'rapporte', rec.id, { joueur: alice.id, montant: '10' })).text).toContain(DENIAL_MESSAGES.forbidden);
    const i = await preview();
    const b = await click(c, i.button('ok'), rec.id);
    expect(b.edits).toHaveLength(0);
    expect(await prisma().contribution.count()).toBe(0);
  });
});
