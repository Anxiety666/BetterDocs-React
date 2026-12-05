import { describe, expect, it } from 'vitest';
import { ConfigError, loadBotConfig, loadWebConfig } from '../src';

const SECRET = 'a'.repeat(40);
const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  DISCORD_CLIENT_ID: '222222222222222222',
  DISCORD_CLIENT_SECRET: 'client-secret-value-0123456789',
  DISCORD_BOT_TOKEN: 'bot-token-value-0123456789-0123456789.abc',
  DISCORD_GUILD_ID: '111111111111111111',
  DISCORD_REDIRECT_URI: 'http://localhost:3000/api/auth/callback',
  ADMIN_DISCORD_USER_ID: '333333333333333333',
  SESSION_SECRET: SECRET,
};

describe('configuration', () => {
  it('charge une configuration valide et déduit l’origine du site', () => {
    const c = loadWebConfig(valid);
    expect(c.appOrigin).toBe('http://localhost:3000');
    expect(c.sessionMaxAgeMs).toBe(24 * 3_600_000);
    expect(c.trustProxy).toBe(false);
  });
  it('refuse les variables manquantes sans divulguer de valeurs', () => {
    const { SESSION_SECRET: _omit, ...rest } = valid;
    expect(() => loadWebConfig(rest)).toThrow(ConfigError);
    try {
      loadWebConfig({ ...rest, DISCORD_CLIENT_SECRET: 'court' });
    } catch (e) {
      expect(String(e)).not.toContain('court');
    }
  });
  it('refuse un identifiant Discord invalide', () => {
    expect(() => loadWebConfig({ ...valid, DISCORD_GUILD_ID: 'abc' })).toThrow();
  });
  it('exige HTTPS et des secrets non factices en production', () => {
    expect(() => loadWebConfig({ ...valid, NODE_ENV: 'production' })).toThrow(/HTTPS/);
    expect(() =>
      loadWebConfig({
        ...valid,
        NODE_ENV: 'production',
        DISCORD_REDIRECT_URI: 'https://x.test/api/auth/callback',
        SESSION_SECRET: 'change-me-' + 'x'.repeat(30),
      }),
    ).toThrow(/factice/);
    expect(loadWebConfig({ ...valid, NODE_ENV: 'production', DISCORD_REDIRECT_URI: 'https://x.test/api/auth/callback' }).isProduction).toBe(
      true,
    );
  });
  it("interdit la surcharge de l'API Discord en production", () => {
    expect(() =>
      loadWebConfig({
        ...valid,
        NODE_ENV: 'production',
        DISCORD_REDIRECT_URI: 'https://x.test/cb',
        DISCORD_API_BASE_URL: 'http://evil.test',
      }),
    ).toThrow(/interdite/);
  });
  it('la config du bot ne requiert ni secret client ni secret de session', () => {
    const c = loadBotConfig({
      DATABASE_URL: valid.DATABASE_URL,
      DISCORD_BOT_TOKEN: valid.DISCORD_BOT_TOKEN,
      DISCORD_GUILD_ID: valid.DISCORD_GUILD_ID,
    });
    expect(c.guildId).toBe(valid.DISCORD_GUILD_ID);
    expect(c).not.toHaveProperty('clientSecret');
    expect(c).not.toHaveProperty('sessionSecret');
  });
  it('traite les valeurs vides comme absentes', () => {
    expect(() => loadWebConfig({ ...valid, SESSION_SECRET: '' })).toThrow();
  });

  describe('fraîcheur des permissions (phase 1.1)', () => {
    it('valeurs par défaut : 60 s ordinaire, 10 s sensible, aucune tolérance configurable', () => {
      const c = loadWebConfig(valid);
      expect(c.permissionsMaxAgeSeconds).toBe(60);
      expect(c.sensitiveMaxAgeSeconds).toBe(10);
      expect(c).not.toHaveProperty('staleGraceSeconds');
    });
    it("refuse une validité de cache supérieure à 60 s (plus de 300 s ni d'heure de grâce)", () => {
      expect(() => loadWebConfig({ ...valid, PERMISSIONS_MAX_AGE_SECONDS: '300' })).toThrow(/PERMISSIONS_MAX_AGE_SECONDS/);
      expect(() => loadWebConfig({ ...valid, PERMISSIONS_MAX_AGE_SECONDS: '61' })).toThrow();
      expect(() => loadWebConfig({ ...valid, SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS: '61' })).toThrow();
      expect(loadWebConfig({ ...valid, PERMISSIONS_MAX_AGE_SECONDS: '60' }).permissionsMaxAgeSeconds).toBe(60);
    });
    it('le délai du sensible ne peut pas dépasser celui de l’ordinaire ; 0 = toujours en direct', () => {
      expect(() => loadWebConfig({ ...valid, PERMISSIONS_MAX_AGE_SECONDS: '20', SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS: '30' })).toThrow(
        /Ne peut pas dépasser/,
      );
      expect(loadWebConfig({ ...valid, SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS: '0' }).sensitiveMaxAgeSeconds).toBe(0);
    });
    it("l'ancienne variable de tolérance est ignorée (aucun effet)", () => {
      const c = loadWebConfig({ ...valid, PERMISSIONS_STALE_GRACE_SECONDS: '3600' });
      expect(JSON.stringify(c)).not.toContain('3600');
    });
  });
});
