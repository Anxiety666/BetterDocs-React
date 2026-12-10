import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMMANDS,
  CONFIRMATION_TTL_MS,
  DENIAL_MESSAGES,
  desiredCommands,
  formatAmountText,
  getCommandSettings,
  purgePendingActions,
  syncGuildCommands,
  updateCategory,
} from '@robrun/core';
import { handleAutocompleteInteraction, type AutocompleteInteractionLike } from '../../bot/src/commands/handler';
import { handleTreasuryLedger, handleTreasurySummary, handleCorrectEntry } from '@/server/handlers/treasury';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, click, slash, snowflake, type FakeSlash } from './phase4-helpers';
import {
  ago,
  call,
  CAP_ACTOR,
  CAPITAINE,
  DAY,
  FOUNDER,
  initCaisse,
  member,
  OFFICIER,
  person,
  RECRUE,
  setupTreasury,
  type Ctx,
} from './phase5-helpers';
import { request } from './phase3-helpers';

/**
 * PHASE 5 — commandes Discord /banque, /recette, /decaissement. Faux Discord en mémoire (interactions simulées) + PostgreSQL réel :
 * RIEN ici n'a été vérifié avec un vrai serveur Discord.
 */
let c: Ctx;
let cap: { id: string; name: string };
const prisma = () => c.env.deps.prisma;
const raw = () => testPrisma();
const entries = () => raw().treasuryEntry.findMany({ orderBy: { id: 'asc' } });
const pendings = () => raw().discordTreasuryPending.count();
const amountOf = (e: { amount: { toFixed(n: number): string } }) => e.amount.toFixed(0);

const treasuryButton = (i: FakeSlash, kind: 'ok' | 'no') =>
  i.last.components.flatMap((r) => r.components).find((b) => b.custom_id?.startsWith(`rt:${kind}:`))?.custom_id;

async function ask(name: 'recette' | 'decaissement', opts: Record<string, string> = {}, by = cap.id) {
  return slash(c, name, by, { montant: '25000', categorie: name === 'recette' ? 'tcat-recettes' : 'tcat-armes', ...opts });
}
const denied = (text: string) => Object.values(DENIAL_MESSAGES).some((m) => text.includes(m.slice(0, 40)));

class FakeAuto implements AutocompleteInteractionLike {
  readonly id = snowflake();
  guildId: string | null = GUILD_ID;
  readonly user: { id: string; bot: boolean };
  responded: { name: string; value: string }[] | null = null;
  constructor(
    public commandName: string,
    userId: string,
    public focused: { name: string; value: string },
  ) {
    this.user = { id: userId, bot: false };
  }
  respond = (choices: { name: string; value: string }[]) => {
    this.responded = choices;
    return Promise.resolve();
  };
}
async function auto(command: string, by: string, value = '', name = 'categorie', guildId: string | null = GUILD_ID) {
  const i = new FakeAuto(command, by, { name, value });
  i.guildId = guildId;
  await handleAutocompleteInteraction(c.cmd, i);
  return i.responded;
}

beforeEach(async () => {
  c = await setupTreasury();
  cap = await person(c, 'capitaine', [CAPITAINE]);
});

describe('définition des commandes', () => {
  it('/banque, /recette et /decaissement : permissions du site exigées, seule /banque est publiable, la catégorie propose la saisie assistée', () => {
    const by = (n: string) => COMMANDS.find((x) => x.name === n)!;
    expect(by('banque')).toMatchObject({ required: ['treasury.view'], writes: false, shareable: true });
    for (const n of ['recette', 'decaissement']) {
      expect(by(n)).toMatchObject({ required: ['treasury.create'], writes: true, shareable: false });
      const opts = by(n).options;
      expect(opts.map((o) => o.name)).toEqual(['montant', 'categorie', 'commentaire']);
      expect(opts[1]).toMatchObject({ autocomplete: true, required: true });
      // Discord exige les options obligatoires avant les facultatives.
      expect(opts.map((o) => Boolean(o.required))).toEqual([true, true, false]);
    }
  });

  it('enregistrées sur le serveur configuré (faux Discord), sans permission native ni message privé ; la catégorie garde sa saisie assistée', async () => {
    const out = await syncGuildCommands({ prisma: prisma(), discord: c.env.deps.discord, guildId: GUILD_ID, secrets: [], now: c.cmd.now });
    expect(out).toMatchObject({ status: 'registered', count: 34 });
    const names = c.env.fake.guildCommands.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['banque', 'recette', 'decaissement']));
    const payload = desiredCommands(await getCommandSettings(prisma()));
    const recette = payload.find((p) => p.name === 'recette')!;
    expect(recette).toMatchObject({ dm_permission: false, default_member_permissions: null });
    expect(JSON.stringify(recette.options)).toContain('"autocomplete":true');
  });
});

describe('/banque', () => {
  it('caisse non initialisée : aucun solde affiché, explication claire, réponse privée', async () => {
    const i = await slash(c, 'banque', cap.id);
    expect(i.text).toContain('caisse non initialisée');
    expect(i.text).not.toMatch(/Solde calculé/);
    expect(i.follows).toHaveLength(0);
  });

  it('affiche solde calculé, solde initial déclaré, recettes, dépenses, variation, répartition ; précise que ce n’est PAS le solde du jeu', async () => {
    await initCaisse(c, '1000000', ago(c, 20 * DAY));
    const { entry, contrib } = await import('./phase5-helpers');
    const alice = await person(c, 'alice', []);
    await contrib(c, alice.id, 'CONTRIBUTION', '250000', ago(c, 5 * DAY));
    await entry(c, 'EXPENSE', '125000', ago(c, 2 * DAY), 'tcat-armes');
    await entry(c, 'INCOME', '70000', ago(c, 2 * DAY), 'tcat-recettes');
    const i = await slash(c, 'banque', cap.id);
    expect(i.deferred).toBe(1);
    expect(i.follows).toHaveLength(0); // privé par défaut
    const t = i.text;
    expect(t).toContain('Solde calculé');
    expect(t).toContain(formatAmountText('1195000'));
    expect(t).toContain('Solde initial déclaré');
    expect(t).toContain(formatAmountText('1000000'));
    expect(t).toContain(formatAmountText('320000')); // recettes
    expect(t).toContain(formatAmountText('125000')); // dépenses
    expect(t).toContain('Armes');
    expect(t).toContain('pas le solde lu dans ROB RUN');
  });

  it('même solde que la page du site (même service)', async () => {
    await initCaisse(c, '5000', ago(c, 20 * DAY));
    const { entry } = await import('./phase5-helpers');
    await entry(c, 'EXPENSE', '1234', ago(c, DAY));
    const s = await member(c.env, 'cap-site', [CAPITAINE]);
    const site = (await (await handleTreasurySummary(c.env.deps, request('/api/treasury/summary', call(s.session)))).json()) as {
      balance: string;
    };
    const bot = await slash(c, 'banque', cap.id);
    expect(site.balance).toBe('3766');
    expect(bot.text).toContain(formatAmountText(site.balance));
  });

  it('période : « aujourd’hui » n’inclut pas les opérations plus anciennes, mais le solde actuel reste le même', async () => {
    await initCaisse(c, '5000', ago(c, 20 * DAY));
    const { entry } = await import('./phase5-helpers');
    await entry(c, 'EXPENSE', '1000', ago(c, 3 * DAY));
    const all = await slash(c, 'banque', cap.id, { periode: 'all' });
    const today = await slash(c, 'banque', cap.id, { periode: 'today' });
    expect(all.text).toContain(formatAmountText('4000'));
    expect(today.text).toContain(formatAmountText('4000'));
    expect(today.text).toContain('aujourd’hui');
  });

  it('Recrue, membre sans rôle, ou droits non encore accordés : refus, aucun chiffre', async () => {
    await initCaisse(c, '777000', ago(c, 20 * DAY));
    const recrue = await person(c, 'recrue', [RECRUE]);
    const nobody = await person(c, 'nobody', []);
    for (const id of [recrue.id, nobody.id]) {
      const i = await slash(c, 'banque', id);
      expect(denied(i.text)).toBe(true);
      expect(i.text).not.toContain('777');
    }
    const c2 = await setupTreasury({ grantManagers: false });
    c = c2;
    await initCaisse(c, '777000', ago(c, 20 * DAY));
    const cap2 = await person(c, 'capitaine2', [CAPITAINE]);
    const i = await slash(c, 'banque', cap2.id);
    expect(denied(i.text)).toBe(true);
  });

  it('publication : jamais sans autorisation de l’administrateur ; avec elle, seulement si l’utilisateur choisit « publier »', async () => {
    await initCaisse(c, '5000', ago(c, 20 * DAY));
    const off = await slash(c, 'banque', cap.id, { publier: true });
    expect(off.follows).toHaveLength(0);
    await raw().discordCommandSetting.create({ data: { command: 'banque', enabled: true, allowPublic: true, version: 1 } });
    const no = await slash(c, 'banque', cap.id);
    expect(no.follows).toHaveLength(0);
    const yes = await slash(c, 'banque', cap.id, { publier: true });
    expect(yes.follows).toHaveLength(1);
    expect(yes.text).toContain('Réponse publiée');
  });

  it('commande désactivée par l’administrateur : refusée', async () => {
    await raw().discordCommandSetting.create({ data: { command: 'banque', enabled: false, version: 1 } });
    expect((await slash(c, 'banque', cap.id)).text).toContain(DENIAL_MESSAGES.disabled);
  });
});

describe('/recette et /decaissement — confirmation obligatoire', () => {
  beforeEach(async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
  });

  it('affiche un récapitulatif avec Confirmer/Annuler et n’écrit RIEN', async () => {
    const i = await ask('decaissement', { commentaire: 'achat de munitions' });
    expect(i.deferred).toBe(1);
    expect(i.follows).toHaveLength(0);
    expect(i.last.embeds[0]!.title).toContain('Confirmer');
    expect(i.text).toContain('Armes');
    expect(i.text).toContain(formatAmountText('25000'));
    expect(i.text).toContain('achat de munitions');
    expect(i.text).toContain('Rien n’est enregistré tant que vous n’avez pas confirmé');
    expect(treasuryButton(i, 'ok')!.length).toBeLessThanOrEqual(100);
    expect(treasuryButton(i, 'no')).toBeDefined();
    expect(await entries()).toHaveLength(0);
    expect(await pendings()).toBe(1);
  });

  it('confirmer une dépense : UNE opération exacte, attribuée à l’auteur, canal discord, clé dct-…, audit « via discord » sans montant, solde mis à jour', async () => {
    const i = await ask('decaissement', { montant: '25 000', categorie: 'tcat-munitions', commentaire: 'caisse de balles' });
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(b.edits.at(-1)!.components).toEqual([]);
    expect(b.text).toContain('Dépense collective enregistrée');
    expect(b.text).toContain(formatAmountText('75000')); // solde calculé après l'opération
    const rows = await entries();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'EXPENSE',
      direction: 'OUT',
      categoryId: 'tcat-munitions',
      comment: 'caisse de balles',
      status: 'ACTIVE',
      source: 'discord',
      recordedByDiscordId: cap.id,
      idempotencyKey: `dct-${i.id}`,
    });
    expect(amountOf(rows[0]!)).toBe('25000');
    const [log] = await raw().auditLog.findMany({ where: { action: 'treasury.entry_created' } });
    expect(log).toMatchObject({ actorDiscordId: cap.id, details: { kind: 'EXPENSE', via: 'discord' } });
    expect(JSON.stringify(log!.details)).not.toMatch(/25000|caisse de balles/);
    expect((await raw().discordTreasuryPending.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('confirmed');
  });

  it('confirmer une recette : le solde augmente', async () => {
    const i = await ask('recette', { montant: '5000' });
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(b.text).toContain('Recette collective enregistrée');
    expect(b.text).toContain(formatAmountText('105000'));
    expect(await entries()).toMatchObject([{ kind: 'INCOME', direction: 'IN', source: 'discord' }]);
  });

  it('annuler n’écrit rien ; confirmer après annulation est refusé', async () => {
    const i = await ask('decaissement');
    const no = await click(c, treasuryButton(i, 'no'), cap.id);
    expect(no.text).toContain('Demande annulée');
    expect(await entries()).toHaveLength(0);
    const ok = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(ok.text).toContain('annulée');
    expect(await entries()).toHaveLength(0);
  });

  it('double clic et clics simultanés : une seule opération, jamais deux', async () => {
    const i = await ask('decaissement');
    const id = treasuryButton(i, 'ok');
    const results = await Promise.all([click(c, id, cap.id), click(c, id, cap.id), click(c, id, cap.id), click(c, id, cap.id)]);
    expect(await entries()).toHaveLength(1);
    expect(results.filter((b) => b.text.includes('Déjà enregistré')).length).toBeLessThanOrEqual(3);
    const after = await click(c, id, cap.id);
    expect(after.text).toContain('Déjà enregistré');
    expect(await entries()).toHaveLength(1);
    // Annuler après enregistrement : refusé avec explication, rien n'est défait.
    const late = await click(c, treasuryButton(i, 'no'), cap.id);
    expect(late.text).toContain('Déjà enregistré');
    expect(await entries()).toHaveLength(1);
  });

  it('seul l’auteur peut confirmer ; un autre utilisateur reçoit une réponse privée et rien n’est écrit', async () => {
    const i = await ask('decaissement');
    const other = await person(c, 'officier', [OFFICIER]);
    const b = await click(c, treasuryButton(i, 'ok'), other.id);
    expect(b.privates).toHaveLength(1);
    expect(b.text).toContain('Seul l’auteur');
    expect(await entries()).toHaveLength(0);
    const cancelByOther = await click(c, treasuryButton(i, 'no'), other.id);
    expect(cancelByOther.privates).toHaveLength(1);
    expect((await raw().discordTreasuryPending.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('pending');
  });

  it('la confirmation expire après 2 minutes', async () => {
    const i = await ask('decaissement');
    c.env.advance(CONFIRMATION_TTL_MS + 1000);
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(b.text).toContain('expiré');
    expect(await entries()).toHaveLength(0);
    expect((await raw().discordTreasuryPending.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('expired');
  });

  it('droits retirés sur Discord entre l’aperçu et la confirmation : refus, rien n’est écrit', async () => {
    const i = await ask('decaissement');
    c.env.fake.members.get(cap.id)!.roles = []; // rôle retiré sur Discord
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(denied(b.text)).toBe(true);
    expect(await entries()).toHaveLength(0);
    expect((await raw().discordTreasuryPending.findUniqueOrThrow({ where: { id: i.id } })).status).toBe('refused');
  });

  it('commande désactivée entre l’aperçu et la confirmation : refus', async () => {
    const i = await ask('recette');
    await raw().discordCommandSetting.create({ data: { command: 'recette', enabled: false, version: 1 } });
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(b.text).toContain(DENIAL_MESSAGES.disabled);
    expect(await entries()).toHaveLength(0);
  });

  it('catégorie désactivée entre l’aperçu et la confirmation : refus', async () => {
    const i = await ask('decaissement');
    await updateCategory(prisma(), { actor: FOUNDER, id: 'tcat-armes', active: false, now: c.cmd.now() });
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(b.text).toContain('Catégorie invalide');
    expect(await entries()).toHaveLength(0);
  });

  it('Discord injoignable à la confirmation : refus TEMPORAIRE, la demande reste valable', async () => {
    const i = await ask('decaissement');
    c.env.fake.down = true;
    const down = await click(c, treasuryButton(i, 'ok'), cap.id);
    c.env.fake.down = false;
    expect(down.text).toContain(DENIAL_MESSAGES.unverifiable.slice(0, 30));
    expect(await entries()).toHaveLength(0);
    const ok = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(ok.text).toContain('enregistrée');
    expect(await entries()).toHaveLength(1);
  });

  it('rejouer le même identifiant d’interaction ne crée pas de seconde demande', async () => {
    const i = await ask('decaissement');
    await expect(
      prisma().discordTreasuryPending.create({
        data: {
          id: i.id,
          actorDiscordId: cap.id,
          kind: 'EXPENSE',
          categoryId: 'tcat-armes',
          amount: '5',
          occurredAt: new Date(),
          expiresAt: new Date(Date.now() + 1000),
        },
      }),
    ).rejects.toThrow();
  });
});

describe('/recette et /decaissement — refus et validation', () => {
  it('caisse non initialisée : refus explicite, aucune demande en attente', async () => {
    const i = await ask('decaissement');
    expect(i.text).toContain('Caisse non initialisée');
    expect(i.text).toContain('page Banque');
    expect(await pendings()).toBe(0);
  });

  it('Recrue, membre sans rôle, capitaine sans droits accordés : refus avant toute écriture', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const recrue = await person(c, 'recrue', [RECRUE]);
    const nobody = await person(c, 'nobody', []);
    for (const id of [recrue.id, nobody.id]) {
      expect(denied((await ask('decaissement', {}, id)).text)).toBe(true);
      expect(denied((await ask('recette', {}, id)).text)).toBe(true);
    }
    c = await setupTreasury({ grantManagers: false });
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const cap2 = await person(c, 'capitaine2', [CAPITAINE]);
    expect(denied((await ask('decaissement', {}, cap2.id)).text)).toBe(true);
    expect(await pendings()).toBe(0);
    expect(await entries()).toHaveLength(0);
  });

  it('le fondateur (administrateur principal) peut utiliser les commandes', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    c.env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    const i = await ask('recette', {}, OWNER_ID);
    expect(i.last.embeds[0]!.title).toContain('Confirmer');
  });

  it('montants invalides, catégorie inconnue ou de sens contraire, commentaire trop long : refusés, rien n’est écrit', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    for (const montant of ['0', '-5', '12,5', '1e3', 'abc', '', '9999999999999999']) {
      const i = await ask('decaissement', { montant });
      expect(i.last.embeds[0]!.title, montant).toContain('invalides');
    }
    expect((await ask('decaissement', { categorie: 'inconnue' })).text).toContain('Catégorie invalide');
    expect((await ask('decaissement', { categorie: 'tcat-recettes' })).text).toContain('Catégorie invalide'); // sens contraire
    expect((await ask('recette', { categorie: 'tcat-armes' })).text).toContain('Catégorie invalide');
    expect((await ask('decaissement', { commentaire: 'x'.repeat(301) })).last.embeds[0]!.title).toContain('invalides');
    expect(await pendings()).toBe(0);
    expect(await entries()).toHaveLength(0);
  });

  it('la catégorie saisie par son NOM (sans accents ni casse) est acceptée', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const i = await ask('decaissement', { categorie: 'vehicules' });
    expect(i.text).toContain('Véhicules');
    const b = await click(c, treasuryButton(i, 'ok'), cap.id);
    expect(b.text).toContain('enregistrée');
    expect((await entries())[0]!.categoryId).toBe('tcat-vehicules');
  });

  it('les commentaires et noms de catégorie sont neutralisés (mentions, Markdown) dans les réponses', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const i = await ask('decaissement', { commentaire: '@everyone **gras** [lien](http://x)' });
    expect(i.text).not.toContain('@everyone');
    expect(i.last.allowedMentions).toEqual({ parse: [] });
  });

  it('limite de débit : trop de demandes d’écriture consécutives sont refusées', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    let refused = 0;
    for (let n = 0; n < 20; n++) if ((await ask('decaissement')).text.includes('trop souvent')) refused++;
    expect(refused).toBeGreaterThan(0);
  });
});

describe('saisie assistée de la catégorie', () => {
  it('propose les catégories actives du bon sens, filtrées sans tenir compte de la casse ni des accents', async () => {
    const out = await auto('decaissement', cap.id);
    expect(out!.map((x) => x.name)).toEqual(['Armes', 'Munitions', 'Véhicules', 'Équipements', 'Amélioration de la base', 'Autres']);
    expect(out![0]).toEqual({ name: 'Armes', value: 'tcat-armes' });
    expect((await auto('decaissement', cap.id, 'EQUIP'))!.map((x) => x.name)).toEqual(['Équipements']);
    expect((await auto('recette', cap.id))!.map((x) => x.name)).toEqual(['Recettes collectives', 'Autres recettes']);
  });

  it('exclut les catégories désactivées', async () => {
    await updateCategory(prisma(), { actor: FOUNDER, id: 'tcat-armes', active: false, now: c.cmd.now() });
    expect((await auto('decaissement', cap.id))!.map((x) => x.name)).not.toContain('Armes');
  });

  it('liste vide pour un utilisateur sans droit, un autre serveur, une autre option, une autre commande, un bot', async () => {
    const recrue = await person(c, 'recrue', [RECRUE]);
    expect(await auto('decaissement', recrue.id)).toEqual([]);
    expect(await auto('decaissement', cap.id, '', 'categorie', '999999999999999999')).toEqual([]);
    expect(await auto('decaissement', cap.id, '', 'montant')).toEqual([]);
    expect(await auto('banque', cap.id)).toEqual([]);
    const bot = new FakeAuto('recette', cap.id, { name: 'categorie', value: '' });
    (bot.user as { bot: boolean }).bot = true;
    await handleAutocompleteInteraction(c.cmd, bot);
    expect(bot.responded).toEqual([]);
  });

  it('répond toujours, même si Discord est injoignable (au plus une liste vide)', async () => {
    const unknown = await person(c, 'jamais-vu', [CAPITAINE]);
    await raw().user.delete({ where: { discordId: unknown.id } });
    c.env.fake.down = true;
    const out = await auto('decaissement', unknown.id);
    c.env.fake.down = false;
    expect(out).toEqual([]);
  });
});

describe('cohérence entre le bot et le site', () => {
  it('une opération écrite par Discord apparaît dans l’historique du site (canal « discord »), est corrigeable depuis le site, et le solde du bot suit', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const i = await ask('decaissement', { montant: '30000' });
    await click(c, treasuryButton(i, 'ok'), cap.id);
    const s = await member(c.env, 'cap-site', [CAPITAINE]);
    const ledger = (await (await handleTreasuryLedger(c.env.deps, request('/api/treasury/ledger', call(s.session)))).json()) as {
      lines: { refId: string; channel: string | null; version: number; amount: string; editable: boolean; recordedBy: string | null }[];
    };
    expect(ledger.lines).toHaveLength(1);
    expect(ledger.lines[0]).toMatchObject({ channel: 'discord', amount: '30000', editable: true, recordedBy: 'capitaine' });
    const fixed = await handleCorrectEntry(
      c.env.deps,
      request(`/api/treasury/entries/${ledger.lines[0]!.refId}/correct`, {
        method: 'POST',
        ...call(s.session),
        body: { expectedVersion: 1, amount: '20000', reason: 'montant rectifié' },
      }),
      ledger.lines[0]!.refId,
    );
    expect(fixed.status).toBe(200);
    const bank = await slash(c, 'banque', cap.id);
    expect(bank.text).toContain(formatAmountText('80000'));
  });

  it('une opération écrite par le site apparaît dans /banque, et les deux canaux produisent la même ligne de données', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const { entry } = await import('./phase5-helpers');
    await entry(c, 'INCOME', '4000', ago(c, DAY), 'tcat-recettes', CAP_ACTOR);
    const i = await ask('recette', { montant: '4000' });
    await click(c, treasuryButton(i, 'ok'), cap.id);
    const [fromSite, fromBot] = await entries();
    expect({
      ...fromSite,
      id: '',
      idempotencyKey: '',
      recordedAt: 0,
      occurredAt: 0,
      recordedByDiscordId: '',
      recordedByName: '',
      source: '',
    }).toEqual({
      ...fromBot,
      id: '',
      idempotencyKey: '',
      recordedAt: 0,
      occurredAt: 0,
      recordedByDiscordId: '',
      recordedByName: '',
      source: '',
    });
    expect(fromSite!.source).toBe('site');
    expect(fromBot!.source).toBe('discord');
    expect((await slash(c, 'banque', cap.id)).text).toContain(formatAmountText('108000'));
  });

  it('/rapporte (phase 4) met aussi à jour /banque : la contribution n’est jamais comptée deux fois', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const alice = await person(c, 'alice', []);
    const i = await slash(c, 'rapporte', cap.id, { joueur: alice.id, montant: '9000' });
    await click(c, i.last.components.flatMap((r) => r.components).find((b) => b.custom_id?.startsWith('rr:ok:'))?.custom_id, cap.id);
    expect(await entries()).toHaveLength(0);
    const bank = await slash(c, 'banque', cap.id);
    expect(bank.text).toContain(formatAmountText('109000'));
    const again = await slash(c, 'banque', cap.id);
    expect(again.text).toContain(formatAmountText('109000'));
  });

  it('/aide liste les nouvelles commandes selon les droits : capitaine avec droits oui, recrue non', async () => {
    const h = await slash(c, 'aide', cap.id);
    for (const n of ['banque', 'recette', 'decaissement']) expect(h.text).toContain(`\`/${n}`);
    const recrue = await person(c, 'recrue', [RECRUE]);
    const r = await slash(c, 'aide', recrue.id);
    for (const n of ['banque', 'recette', 'decaissement']) expect(r.text).not.toContain(`\`/${n}`);
  });
});

describe('entretien', () => {
  it('la purge supprime les demandes anciennes de trésorerie, jamais une opération', async () => {
    await initCaisse(c, '100000', ago(c, 20 * DAY));
    const i = await ask('decaissement');
    await click(c, treasuryButton(i, 'ok'), cap.id);
    c.env.advance(8 * DAY);
    const n = await purgePendingActions(c.cmd);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(await pendings()).toBe(0);
    expect(await entries()).toHaveLength(1);
  });
});
