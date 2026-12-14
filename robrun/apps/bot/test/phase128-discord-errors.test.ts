import { describe, expect, it } from 'vitest';
import { explainDiscordError } from '../src/commands/discord-errors';

describe('explainDiscordError (phase 12.8)', () => {
  it.each([
    [{ code: 10062 }, 'Réponse expirée'],
    [{ code: 40060 }, 'Réponse expirée'],
    [{ code: 10003 }, 'Salon ou message introuvable'],
    [{ code: 50013 }, 'Droits insuffisants pour le bot'],
    [{ status: 403 }, 'Droits insuffisants pour le bot'],
    [{ code: 50007 }, 'Messages privés fermés'],
    [{ status: 429 }, 'Discord demande de patienter'],
    [{ status: 503 }, 'Discord est indisponible'],
    [new Error('boum'), 'Erreur'],
    [null, 'Erreur'],
  ])('%j → %s', (err, title) => {
    expect(explainDiscordError(err).title).toBe(title);
  });

  it('ne révèle jamais de détail technique', () => {
    const r = explainDiscordError({ code: 50013, status: 403, message: 'Missing Access token abc' });
    expect(JSON.stringify(r)).not.toMatch(/token|abc|Missing Access/);
  });
});
