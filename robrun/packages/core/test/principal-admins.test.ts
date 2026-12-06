import { describe, expect, it } from 'vitest';
import { ConfigError, MAX_PRINCIPAL_ADMINS, isPrincipalAdmin, loadBotConfig, loadWebConfig, resolvePrincipalAdmins } from '../src';

/**
 * PHASE 5.1 — plusieurs administrateurs principaux : lecture de la configuration (liste + ancienne variable), validation sans
 * divulgation de valeur, et test d'appartenance exact.
 */
const A = '111111111111111111';
const B = '222222222222222222';
const C = '333333333333333333';

describe('resolvePrincipalAdmins', () => {
  it('liste séparée par des virgules : espaces tolérés, ordre conservé, doublons supprimés', () => {
    const r = resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: ` ${A} , ${B},${A},\n ${C} ` });
    expect(r).toEqual({ ids: [A, B, C], source: 'list', legacyIgnored: false, issues: [] });
  });

  it('une virgule finale ou doublée est tolérée', () => {
    expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: `${A},,${B},` }).ids).toEqual([A, B]);
  });

  it('un seul identifiant dans la liste', () => {
    expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: A })).toMatchObject({ ids: [A], source: 'list' });
  });

  it('ancienne variable seule : toujours acceptée (compatibilité)', () => {
    expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_ID: A })).toEqual({ ids: [A], source: 'legacy', legacyIgnored: false, issues: [] });
  });

  it('les DEUX renseignées : la liste fait foi, l’ancienne est ignorée (jamais d’union silencieuse)', () => {
    const r = resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: `${A},${B}`, ADMIN_DISCORD_USER_ID: C });
    expect(r.ids).toEqual([A, B]);
    expect(r.ids).not.toContain(C);
    expect(r.legacyIgnored).toBe(true);
  });

  it('aucune variable (ou valeurs vides) : aucun administrateur, sans erreur', () => {
    expect(resolvePrincipalAdmins({})).toEqual({ ids: [], source: 'none', legacyIgnored: false, issues: [] });
    expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: '  ', ADMIN_DISCORD_USER_ID: '' }).source).toBe('none');
  });

  it('un élément invalide invalide TOUTE la liste (échec fermé : jamais de liste partielle) et le message ne contient aucune valeur', () => {
    const secret = 'jeton-secret-à-ne-jamais-afficher';
    const r = resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: `${A},${secret},${B}` });
    expect(r.ids).toEqual([]);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toContain('n° 2');
    expect(JSON.stringify(r)).not.toContain(secret);
  });

  it.each(['abc', '12345', '1'.repeat(16), '1'.repeat(21), `${A}x`, `<@${A}>`, '-111111111111111111', '1.11111111111111111'])(
    'refuse « %s » (pas un snowflake)',
    (bad) => {
      expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: bad }).issues).not.toEqual([]);
      expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_ID: bad }).issues).not.toEqual([]);
    },
  );

  it('une liste réduite à des virgules est refusée (pas de repli silencieux sur l’ancienne variable)', () => {
    const r = resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: ',,', ADMIN_DISCORD_USER_ID: A });
    expect(r.ids).toEqual([]);
    expect(r.issues.length).toBeGreaterThan(0);
  });

  it(`plafond de ${MAX_PRINCIPAL_ADMINS} administrateurs`, () => {
    const make = (n: number) => Array.from({ length: n }, (_, i) => String(100000000000000000n + BigInt(i))).join(',');
    expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: make(MAX_PRINCIPAL_ADMINS) }).ids).toHaveLength(MAX_PRINCIPAL_ADMINS);
    expect(resolvePrincipalAdmins({ ADMIN_DISCORD_USER_IDS: make(MAX_PRINCIPAL_ADMINS + 1) }).issues).not.toEqual([]);
  });
});

describe('isPrincipalAdmin', () => {
  it('comparaison exacte ; liste vide ou identifiant vide : personne', () => {
    expect(isPrincipalAdmin([A, B], A)).toBe(true);
    expect(isPrincipalAdmin([A, B], B)).toBe(true);
    expect(isPrincipalAdmin([A, B], C)).toBe(false);
    expect(isPrincipalAdmin([A, B], A.slice(0, -1))).toBe(false); // préfixe
    expect(isPrincipalAdmin([A, B], `${A}0`)).toBe(false);
    expect(isPrincipalAdmin([], A)).toBe(false);
    expect(isPrincipalAdmin([''], '')).toBe(false);
    expect(isPrincipalAdmin([A], '')).toBe(false);
  });
});

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  DISCORD_CLIENT_ID: '222222222222222222',
  DISCORD_CLIENT_SECRET: 'client-secret-value-0123456789',
  DISCORD_BOT_TOKEN: 'bot-token-value-0123456789-0123456789.abc',
  DISCORD_GUILD_ID: '111111111111111111',
  DISCORD_REDIRECT_URI: 'http://localhost:3000/api/auth/callback',
  SESSION_SECRET: 'a'.repeat(40),
};

describe('configuration du site et du bot', () => {
  it('site : ADMIN_DISCORD_USER_IDS (plusieurs identifiants)', () => {
    expect(loadWebConfig({ ...valid, ADMIN_DISCORD_USER_IDS: `${A},${B}` }).adminDiscordUserIds).toEqual([A, B]);
  });

  it('site : l’ancienne ADMIN_DISCORD_USER_ID seule fonctionne toujours', () => {
    expect(loadWebConfig({ ...valid, ADMIN_DISCORD_USER_ID: A }).adminDiscordUserIds).toEqual([A]);
  });

  it('site : les deux variables → la liste fait foi', () => {
    expect(loadWebConfig({ ...valid, ADMIN_DISCORD_USER_IDS: B, ADMIN_DISCORD_USER_ID: A }).adminDiscordUserIds).toEqual([B]);
  });

  it('site : aucun administrateur → refus de démarrer (sans cela, personne ne pourrait réparer les permissions)', () => {
    expect(() => loadWebConfig(valid)).toThrow(ConfigError);
    expect(() => loadWebConfig(valid)).toThrow(/administrateur principal/);
  });

  it('site : liste invalide ou ancienne variable invalide → refus, sans divulguer la valeur', () => {
    for (const env of [
      { ADMIN_DISCORD_USER_IDS: `${A},pas-un-id-secret` },
      { ADMIN_DISCORD_USER_ID: 'pas-un-id-secret' },
      { ADMIN_DISCORD_USER_IDS: ',' },
    ]) {
      try {
        loadWebConfig({ ...valid, ...env });
        expect.unreachable('la configuration aurait dû être refusée');
      } catch (e) {
        expect(e).toBeInstanceOf(ConfigError);
        expect(String(e)).not.toContain('pas-un-id-secret');
      }
    }
  });

  it('la liste de la configuration est en lecture seule côté types et ne reflète pas les variables brutes', () => {
    const c = loadWebConfig({ ...valid, ADMIN_DISCORD_USER_IDS: `${A},${B}` });
    expect(Object.keys(c)).not.toContain('ADMIN_DISCORD_USER_IDS');
    expect(Object.keys(c)).not.toContain('adminDiscordUserId'); // l'ancien champ unique n'existe plus côté site
  });

  it('bot : liste facultative ; plusieurs identifiants ; compatibilité du champ historique', () => {
    expect(loadBotConfig({ ...valid }).ownerDiscordIds).toEqual([]);
    expect(loadBotConfig({ ...valid }).ownerDiscordId).toBe('');
    const c = loadBotConfig({ ...valid, ADMIN_DISCORD_USER_IDS: `${B},${C}` });
    expect(c.ownerDiscordIds).toEqual([B, C]);
    expect(c.ownerDiscordId).toBe(B);
    expect(loadBotConfig({ ...valid, ADMIN_DISCORD_USER_ID: A }).ownerDiscordIds).toEqual([A]);
  });

  it('bot : liste invalide → refus (échec fermé)', () => {
    expect(() => loadBotConfig({ ...valid, ADMIN_DISCORD_USER_IDS: `${A},xyz` })).toThrow(ConfigError);
  });
});
