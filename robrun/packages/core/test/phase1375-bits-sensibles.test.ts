import { describe, expect, it } from 'vitest';
import { bitOf, dangerOf } from '../src/discord-manager/bits';

describe('sensibilité des droits Discord (revue de sécurité 13.7.5)', () => {
  it('un masque vide ou courant reste « normal »', () => {
    expect(dangerOf(0n)).toBe('normal');
  });

  it('un bit inconnu (ajouté par Discord depuis) est traité comme sensible', () => {
    expect(dangerOf(1n << 60n)).toBe('sensible');
  });

  it('gérer les expressions et les évènements sont sensibles', () => {
    for (const name of ['MANAGE_GUILD_EXPRESSIONS', 'MANAGE_EVENTS']) {
      const bit = bitOf(name);
      expect(bit, name).toBeTruthy();
      expect(dangerOf(bit as bigint), name).not.toBe('normal');
    }
  });

  it('Administrateur reste critique', () => {
    expect(dangerOf(bitOf('ADMINISTRATOR') as bigint)).toBe('critique');
  });
});
