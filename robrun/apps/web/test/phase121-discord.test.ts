import { beforeEach, describe, expect, it } from 'vitest';
import { saveMemory, setMemorySettings, writeEntry } from '@robrun/core';
import { handleAutocompleteInteraction, handleButtonInteraction } from '../../bot/src/commands/handler';
import { assistantSessions } from '../../bot/src/commands/assistant-handler';
import { AssistantSessions } from '../../bot/src/commands/assistant-session';
import { FakeButton, person, setupCommands, slash, snowflake, type Ctx } from './phase4-helpers';
import type { ReplyPayload } from '../../bot/src/commands/embeds';

/** PHASE 12.1 — commandes Discord de ZOBIUM INTELLIGENCE. Faux Discord uniquement : aucun message réel n'est envoyé. */
const R_WIKI = '740000000000000041';
const R_NONE = '740000000000000042';
const NOW = new Date('2026-12-10T12:00:00Z');
let c: Ctx;
let alice: { id: string };
let bob: { id: string };
let nobody: { id: string };
const db = () => c.env.deps.prisma;

class PublicButton extends FakeButton {
  publics: ReplyPayload[] = [];
  followUpPublic = (p: ReplyPayload) => {
    this.publics.push(p);
    return Promise.resolve();
  };
}
const click = async (id: string, userId: string, fail = false) => {
  const b = new PublicButton(id, userId);
  if (fail) b.deferUpdate = () => Promise.reject(new Error('Unknown interaction'));
  await handleButtonInteraction(c.cmd, b);
  return b;
};
const buttons = (p: ReplyPayload) => p.components.flatMap((r) => r.components);
const ids = (p: ReplyPayload) =>
  buttons(p)
    .map((b) => b.custom_id)
    .filter((x): x is string => !!x);

beforeEach(async () => {
  assistantSessions.current = new AssistantSessions();
  c = await setupCommands();
  for (const [id, perms] of [
    [R_WIKI, ['wiki.view']],
    [R_NONE, ['events.view']],
  ] as const) {
    c.env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 15);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 15 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  const w = (slug: string, nameEn: string, kind: 'WEAPON' | 'GUIDE', data: object, body = '') =>
    writeEntry(
      db(),
      {
        slug,
        kind,
        category: kind === 'WEAPON' ? 'weapons' : 'guides',
        nameEn,
        summary: `Fiche ${nameEn}`,
        body,
        status: 'PUBLISHED',
        reliability: 'MULTI_SOURCE',
        verifiedAt: NOW,
        data,
        sources: [{ publisher: 'MetaForge', retrievedAt: NOW }],
      },
      'IMPORT',
      undefined,
      NOW,
    );
  await w('rifle-a', 'Rifle Alpha', 'WEAPON', {
    buy: 40000,
    weapon: { damage: 30, cooldownMs: 200, range: 60, magazine: 10, reloadMs: 2000, pellets: 1, automatic: true },
  });
  await w('smg-b', 'Smg Bravo', 'WEAPON', {
    buy: 20000,
    weapon: { damage: 12, cooldownMs: 80, range: 25, magazine: 30, reloadMs: 1500, pellets: 1, automatic: true },
  });
  await w('guide-debut', 'Guide du débutant', 'GUIDE', {}, 'Commencez par apprendre la carte et amassez de l’argent avec prudence.');
  alice = await person(c, 'alice', [R_WIKI]);
  bob = await person(c, 'bob', [R_WIKI]);
  nobody = await person(c, 'sansdroit', [R_NONE]);
});

describe('commandes ZOBIUM INTELLIGENCE (Discord)', () => {
  it('réponse différée puis éphémère par défaut, embed professionnel avec limites respectées', async () => {
    const i = await slash(c, 'arme', alice.id, { budget: '50000' });
    expect(i.deferred).toBe(1);
    expect(i.follows).toHaveLength(0);
    const e = (i.last as { embeds: { title?: string; description?: string; footer?: { text: string } }[] }).embeds[0]!;
    expect(e.footer?.text).toContain('pas un modèle de langage');
    expect((e.description ?? '').length).toBeLessThanOrEqual(4096);
    expect(i.text).toContain('Rifle Alpha');
  });

  it('refuse sans wiki.view et à un utilisateur inconnu, sans rien révéler', async () => {
    const i = await slash(c, 'question', nobody.id, { texte: 'Quelle arme acheter ?' });
    expect(i.text).not.toContain('Rifle');
    expect(i.edits).toHaveLength(1);
  });

  it('les 17 commandes répondent (réponse ou précision demandée), sans erreur ni dépassement', async () => {
    const calls: [string, Record<string, string | number>][] = [
      ['question', { texte: 'Quelle arme acheter avec 50 000 $ ?' }],
      ['guide', { sujet: 'débutant' }],
      ['item', { nom: 'Rifle Alpha' }],
      ['cle', { nom: 'clé' }],
      ['arme', { budget: '50000' }],
      ['comparer', { a: 'Rifle Alpha', b: 'Smg Bravo' }],
      ['braquage', { nom: 'banque' }],
      ['loot', { joueurs: 3 }],
      ['rentabilite', { joueurs: 2 }],
      ['vehicule', { nom: 'voiture' }],
      ['base', { sujet: 'base' }],
      ['recherche', { texte: 'rifle' }],
      ['carte', { lieu: 'ville' }],
      ['astuce', { sujet: 'argent' }],
      ['debutant', {}],
      ['police', {}],
      ['prison', {}],
    ];
    for (const [name, opts] of calls) {
      const i = await slash(c, name, alice.id, opts);
      expect(i.edits.length, name).toBeGreaterThan(0);
      for (const p of i.edits) {
        for (const e of (p as { embeds: { title?: string; description?: string; fields?: { name: string; value: string }[] }[] }).embeds) {
          expect((e.title ?? '').length, name).toBeLessThanOrEqual(256);
          expect((e.description ?? '').length, name).toBeLessThanOrEqual(4096);
          for (const f of e.fields ?? []) {
            expect(f.name.length, name).toBeLessThanOrEqual(256);
            expect(f.value.length, name).toBeLessThanOrEqual(1024);
          }
        }
        expect(p.components.length, name).toBeLessThanOrEqual(5);
        for (const b of buttons(p)) expect((b.custom_id ?? '').length, name).toBeLessThanOrEqual(100);
      }
    }
  });

  it('autocomplétion : au plus 25 choix de 100 caractères, vide sans droit', async () => {
    const run = async (userId: string, value: string) => {
      let out: { name: string; value: string }[] = [];
      await handleAutocompleteInteraction(c.cmd, {
        id: snowflake(),
        commandName: 'item',
        user: { id: userId, bot: false },
        guildId: c.cmd.guildId,
        focused: { name: 'nom', value },
        respond: (ch: { name: string; value: string }[]) => {
          out = ch;
          return Promise.resolve();
        },
      });
      return out;
    };
    const ok = await run(alice.id, 'rif');
    expect(ok.length).toBeGreaterThan(0);
    expect(ok.length).toBeLessThanOrEqual(25);
    for (const ch of ok) {
      expect(ch.name.length).toBeLessThanOrEqual(100);
      expect(ch.value.length).toBeLessThanOrEqual(100);
    }
    expect(await run(nobody.id, 'rif')).toEqual([]);
  });

  it('le contexte est propre à chaque utilisateur (le budget d’Alice ne passe pas à Bob)', async () => {
    await slash(c, 'question', alice.id, { texte: 'Quelle arme acheter avec 50 000 $ ?' });
    expect(assistantSessions.current.context(alice.id).budget).toBe(50000);
    expect(assistantSessions.current.context(bob.id).budget).toBeUndefined();
  });

  it('boutons : réservés à l’auteur, droits revérifiés, session expirée ou interaction expirée sans plantage', async () => {
    const i = await slash(c, 'arme', alice.id, { budget: '50000' });
    const all = ids(i.last);
    expect(all.length).toBeGreaterThan(0);
    const share = all.find((x) => x.endsWith(':share'));
    const deep = all.find((x) => x.endsWith(':deep'));
    // Autre utilisateur : refus privé, aucun contenu publié
    const intruder = await click(deep ?? all[0]!, bob.id);
    expect(intruder.publics).toHaveLength(0);
    expect(intruder.text).not.toBe('null');
    // Propriétaire : approfondir fonctionne
    if (deep) {
      const mine = await click(deep, alice.id);
      expect(mine.edits.length + mine.privates.length).toBeGreaterThan(0);
    }
    // Partage : seulement si la publication est autorisée pour la commande
    expect(share).toBeUndefined();
    // Interaction Discord expirée : aucune exception
    await expect(click(all[0]!, alice.id, true)).resolves.toBeDefined();
    // Session expirée (redémarrage du bot)
    assistantSessions.current = new AssistantSessions();
    const gone = await click(all[0]!, alice.id);
    expect(gone.text).toContain('plus disponible');
  });

  it('publication : bouton « Partager » seulement si l’administrateur l’a autorisée, et droits revérifiés au clic', async () => {
    await db().discordCommandSetting.create({ data: { command: 'arme', allowPublic: true } });
    const i = await slash(c, 'arme', alice.id, { budget: '50000' });
    const share = ids(i.last).find((x) => x.endsWith(':share'));
    expect(share).toBeDefined();
    const ok = await click(share!, alice.id);
    expect(ok.publics).toHaveLength(1);
    // Droit retiré entre-temps : plus de publication
    await db().rolePermission.deleteMany({ where: { roleId: R_WIKI } });
    const denied = await click(share!, alice.id);
    expect(denied.publics).toHaveLength(0);
  });

  it('publication : un second clic sur « Partager » ne republie rien (anti-doublon) et le dit', async () => {
    await db().discordCommandSetting.create({ data: { command: 'arme', allowPublic: true } });
    const i = await slash(c, 'arme', alice.id, { budget: '50000' });
    const share = ids(i.last).find((x) => x.endsWith(':share'))!;
    const first = await click(share, alice.id);
    expect(first.publics).toHaveLength(1);
    const again = await click(share, alice.id);
    expect(again.publics).toHaveLength(0);
    expect(again.text).toContain('déjà été publiée');
  });

  it('option « publier » : publie le contenu sans bouton de session', async () => {
    await db().discordCommandSetting.create({ data: { command: 'arme', allowPublic: true } });
    const i = await slash(c, 'arme', alice.id, { budget: '50000', publier: true });
    expect(i.follows).toHaveLength(1);
    expect(ids(i.follows[0]!).filter((x) => x.startsWith('zi:'))).toHaveLength(0);
  });

  it('/aide liste les commandes de l’assistant pour qui y a droit', async () => {
    const i = await slash(c, 'aide', alice.id);
    expect(i.text).toContain('ZOBIUM INTELLIGENCE');
    expect(i.text).toContain('/arme');
  });

  it('continuité site ↔ Discord (13.2.1) : la mémoire n’est lue que si le membre a activé la copie', async () => {
    const ua = await db().user.findUniqueOrThrow({ where: { discordId: alice.id } });
    const ub = await db().user.findUniqueOrThrow({ where: { discordId: bob.id } });
    for (const u of [ua, ub]) await saveMemory(db(), u.id, { budget: 50000 });
    await setMemorySettings(db(), ua.id, { discordSync: true }); // Alice seule accepte la continuité
    const asksBudget = async (id: string) => JSON.stringify((await slash(c, 'arme', id, {})).last).includes('Quel est votre budget');
    // Rôle PostgreSQL du bot restreint (CI) : budget retenu et copié vers Discord. Rôle large (propriétaire de test) : ÉCHEC FERMÉ, la
    // mémoire partagée n'est jamais lue — la séparation ne repose pas sur une convention de code.
    expect(await asksBudget(alice.id)).toBe(!process.env.TEST_BOT_DATABASE_URL);
    expect(await asksBudget(bob.id)).toBe(true); // mémoire du site seule : jamais lue par le bot
    await setMemorySettings(db(), ua.id, { discordSync: false });
    assistantSessions.current = new AssistantSessions();
    expect(await asksBudget(alice.id)).toBe(true); // copie supprimée
  });
});
