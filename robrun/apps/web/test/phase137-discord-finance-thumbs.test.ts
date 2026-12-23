import { describe, expect, it } from 'vitest';
import type { FinanceLeaderboardPage } from '@robrun/core';
import { bankEmbed, leaderboardEmbed } from '../../bot/src/commands/embeds';

/** PHASE 13.7 — vignettes des embeds financiers : https seulement, sinon message strictement inchangé. */
const PAGE = {
  sort: 'net',
  period: { kind: 'all' },
  page: 1,
  pageCount: 1,
  entries: [],
  unclassified: { total: 0 },
} as unknown as FinanceLeaderboardPage;
const NOT_INIT = { initialized: false, balance: null, initialization: null } as never;

describe('embeds financiers illustrés', () => {
  it('classement : vignette sur un site https, aucune sinon', () => {
    expect(leaderboardEmbed(PAGE, undefined, 'https://site.example').thumbnail?.url).toBe('https://site.example/icons/trophee-or-128.webp');
    expect(leaderboardEmbed(PAGE, undefined, 'http://site.example').thumbnail).toBeUndefined();
    expect(leaderboardEmbed(PAGE).thumbnail).toBeUndefined();
  });
  it('la banque non initialisée reste sans vignette (message inchangé)', () => {
    expect(bankEmbed(NOT_INIT, 'all', 'https://site.example').thumbnail).toBeUndefined();
  });
});
