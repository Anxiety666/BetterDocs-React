import { beforeEach, describe, expect, it } from 'vitest';
import { COMMANDS } from '@robrun/core';
import { handleButtonInteraction } from '../../bot/src/commands/handler';
import { helpEmbed, parseHelpCid, FOOTER } from '../../bot/src/commands/embeds';
import { CAPITAINE, FakeButton, person, setupCommands, slash, type Ctx } from './phase4-helpers';

/** PHASE 12.6 — `/aide` : menu déroulant par catégorie, premiers pas, exemples, liens Académie/encyclopédie, droits revérifiés au clic. */
const entries = (names?: string[]) =>
  COMMANDS.filter((s) => !names || names.includes(s.name)).map((spec) => ({ spec, available: true as const }));
const flat = (p: { components: { components: unknown[] }[] }) =>
  p.components.flatMap((r) => r.components) as {
    type: number;
    label?: string;
    custom_id?: string;
    url?: string;
    options?: { label: string; value: string; description?: string; default?: boolean }[];
  }[];
const USER = '740000000000000401';

let c: Ctx;
beforeEach(async () => {
  c = await setupCommands();
});

describe('/aide — menu déroulant et premiers pas', () => {
  it('propose un menu (type 3) dans sa propre rangée, avec accueil, premiers pas et chaque catégorie, dans les limites Discord', () => {
    const { components } = helpEmbed(entries(), 0, 'https://clan.example', { userId: USER, view: 'home' });
    expect(components.length).toBeLessThanOrEqual(5);
    const menu = flat({ components }).find((b) => b.type === 3)!;
    expect(components[0]?.components).toHaveLength(1);
    expect(menu.custom_id).toBe(`aide:${USER}:sel`);
    const options = menu.options!;
    expect(options.length).toBeLessThanOrEqual(25);
    expect(options.map((o) => o.value).slice(0, 2)).toEqual(['home', 'start']);
    for (const o of options) {
      expect(o.label.length).toBeLessThanOrEqual(100);
      expect((o.description ?? '').length).toBeLessThanOrEqual(100);
    }
    expect(options.filter((o) => o.default)).toHaveLength(1);
  });

  it('les premiers pas listent les commandes essentielles disponibles seulement, sans droit supplémentaire', () => {
    const rich = helpEmbed(entries(), 0, 'https://clan.example', { userId: USER, view: 'start' }).embed;
    expect(rich.title).toContain('premiers pas');
    const text = JSON.stringify(rich.fields);
    for (const n of ['aide', 'profil', 'question']) expect(text).toContain(`/${n}`);
    const poor = helpEmbed(entries(['aide', 'site']), 5, 'https://clan.example', { userId: USER, view: 'start' }).embed;
    const poorText = JSON.stringify(poor.fields);
    expect(poorText).not.toContain('/question');
    expect(poorText).not.toContain('/banque');
    expect(poorText).toContain('/aide');
  });

  it('une catégorie affiche un exemple de commande ; les liens Académie et Encyclopédie ne sont proposés qu’avec les commandes de savoir', () => {
    const zobium = helpEmbed(entries(), 0, 'https://clan.example', { userId: USER, view: 4 });
    expect(zobium.embed.description).toContain('Exemple');
    const links = flat(zobium).filter((b) => b.url);
    expect(links.map((b) => b.label)).toEqual(expect.arrayContaining(['Académie', 'Encyclopédie']));
    expect(links.find((b) => b.label === 'Académie')?.url).toBe('https://clan.example/academie');
    const noKnowledge = helpEmbed(entries(['aide', 'profil', 'site']), 0, 'https://clan.example', { userId: USER, view: 'home' });
    expect(
      flat(noKnowledge)
        .filter((b) => b.url)
        .map((b) => b.label),
    ).not.toContain('Académie');
  });

  it('identifiants : menu et premiers pas reconnus, valeur inconnue = accueil', () => {
    expect(parseHelpCid(`aide:${USER}:sel`)).toEqual({ userId: USER, view: 'sel' });
    expect(parseHelpCid(`aide:${USER}:start`)).toEqual({ userId: USER, view: 'start' });
    expect(parseHelpCid(`aide:${USER}:zzz`)).toBeNull();
  });

  it('marque EL ZOBIUM dans le pied de page commun', () => {
    expect(FOOTER).toContain('EL ZOBIUM');
  });
});

describe('/aide — clic sur le menu', () => {
  class FakeSelect extends FakeButton {
    constructor(
      customId: string,
      userId: string,
      public values: string[],
    ) {
      super(customId, userId);
    }
  }
  const view = (b: FakeButton) => b.edits.at(-1)!.embeds[0]!;

  it('l’auteur change de vue ; un autre membre est refusé ; une valeur inconnue revient à l’accueil', async () => {
    const alice = await person(c, 'alice', [CAPITAINE]);
    const bob = await person(c, 'bob', [CAPITAINE]);
    const h = await slash(c, 'aide', alice.id);
    const menu = flat(h.edits.at(-1)!).find((b) => b.type === 3)!;
    expect(menu).toBeTruthy();
    const own = new FakeSelect(menu.custom_id!, alice.id, ['start']);
    await handleButtonInteraction(c.cmd, own);
    expect(own.deferred).toBe(1);
    expect(view(own).title).toContain('premiers pas');
    const intruder = new FakeSelect(menu.custom_id!, bob.id, ['start']);
    await handleButtonInteraction(c.cmd, intruder);
    expect(intruder.edits).toHaveLength(0);
    expect(intruder.text).toContain('autre personne');
    const weird = new FakeSelect(menu.custom_id!, alice.id, ['<script>']);
    await handleButtonInteraction(c.cmd, weird);
    expect(view(weird).title).toBe('El Zobbot — aide');
  });
});
