import { beforeEach, describe, expect, it } from 'vitest';
import { handleUpdateProfile } from '@/server/handlers/profile';
import { ROLE_MEMBER } from './helpers';
import { R, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase2();
});

const patch = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleUpdateProfile(env.deps, request('/api/profile', { method: 'PATCH', ...(s ? call(s) : {}), body, ...extra }));
const row = (discordId: string) => env.deps.prisma.user.findUniqueOrThrow({ where: { discordId } });

describe('profil personnel — modification', () => {
  it('enregistre le pseudo ROB RUN (déclaratif) et la présentation, uniquement pour soi', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    const other = await member(env, 'autre', [R.PROFILE]);
    const res = await patch(me.session, { robPseudo: '  Le  Renard ', bio: 'Salut\r\ntout le monde' });
    expect(res.status).toBe(200);
    const body = await json<{ profile: { robPseudo: string; bio: string } }>(res);
    expect(body.profile).toMatchObject({ robPseudo: 'Le Renard', bio: 'Salut\ntout le monde' });
    expect((await row(me.id)).robPseudo).toBe('Le Renard');
    expect((await row(other.id)).robPseudo).toBeNull();
  });

  it('un pseudo vide ou null efface la valeur ; champ absent = inchangé', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    await patch(me.session, { robPseudo: 'Alpha', bio: 'Texte' });
    await patch(me.session, { bio: null });
    expect(await row(me.id)).toMatchObject({ robPseudo: 'Alpha', bio: null });
    await patch(me.session, { robPseudo: '   ' });
    expect((await row(me.id)).robPseudo).toBeNull();
  });

  it('refuse sans session (401), sans profile.update (403), sans CSRF (403), depuis une autre origine (403)', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    const viewOnly = await member(env, 'lecture', [ROLE_MEMBER]); // profile.view sans profile.update
    expect((await patch(null, { bio: 'x' }, { origin: undefined })).status).toBe(401);
    expect((await patch(viewOnly.session, { bio: 'x' })).status).toBe(403);
    expect((await patch(me.session, { bio: 'x' }, { csrf: 'faux' })).status).toBe(403);
    expect((await patch(me.session, { bio: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await row(me.id)).bio).toBeNull();
    expect((await row(viewOnly.id)).bio).toBeNull();
  });

  it('les champs Discord et l’identité d’un autre membre ne sont pas modifiables (schéma strict, rien n’est écrit)', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    const victim = await member(env, 'victime', [R.PROFILE]);
    const victimRow = await row(victim.id);
    const attempts: unknown[] = [
      { bio: 'x', username: 'pirate' },
      { bio: 'x', avatar: 'a'.repeat(32) },
      { bio: 'x', roleIds: [R.ANN_MANAGE] },
      { bio: 'x', discordId: victim.id },
      { bio: 'x', id: victimRow.id },
      { bio: 'x', userId: victimRow.id },
      { bio: 'x', inGuild: false },
      { bio: 'x', permissions: ['admin.access'] },
      { __proto__: null, bio: 'x', constructor: { prototype: { admin: true } } },
      {},
      [],
      'bio',
    ];
    for (const body of attempts) {
      const res = await patch(me.session, typeof body === 'string' ? JSON.stringify(body) : body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await row(victim.id)).toMatchObject({ username: 'victime', bio: null, roleIds: victimRow.roleIds });
    expect(await row(me.id)).toMatchObject({ username: 'moi', bio: null });
    // et aucune route n'accepte un identifiant cible dans l'URL
    const res = await handleUpdateProfile(
      env.deps,
      request(`/api/profile?id=${victimRow.id}`, { method: 'PATCH', ...call(me.session), body: { bio: 'mien' } }),
    );
    expect(res.status).toBe(200);
    expect((await row(victim.id)).bio).toBeNull();
    expect((await row(me.id)).bio).toBe('mien');
  });

  it('valide et nettoie : longueurs, caractères de contrôle, bidirectionnels, invisibles', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    const bad = [
      { robPseudo: 'a'.repeat(33) },
      { robPseudo: '-commence-mal' },
      { robPseudo: 'Joueur‮rnu' }, // inversion de texte
      { robPseudo: 'Jou​eur' }, // espace de largeur nulle
      { robPseudo: 'Joueur\u0000' },
      { robPseudo: '<script>' },
      { bio: 'x'.repeat(501) },
    ];
    for (const body of bad) expect((await patch(me.session, body)).status, JSON.stringify(body)).toBe(422);
    const ok = await patch(me.session, { robPseudo: "Élodie-O'Neil (2)", bio: 'Ligne 1\n\nLigne 2​‮ fin' });
    expect(ok.status).toBe(200);
    expect(await row(me.id)).toMatchObject({ robPseudo: "Élodie-O'Neil (2)", bio: 'Ligne 1\n\nLigne 2 fin' });
    expect((await patch(me.session, { bio: 'x'.repeat(500) })).status).toBe(200);
    expect((await patch(me.session, '{"bio":"x"', { contentType: 'application/json' })).status).toBe(400);
    expect((await patch(me.session, 'bio=x', { contentType: 'text/plain' })).status).toBe(415);
    expect((await patch(me.session, { bio: 'x'.repeat(5000) })).status).toBe(413);
  });

  it('journalise la modification sans jamais copier le contenu saisi', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    await patch(me.session, { robPseudo: 'SecretPseudo', bio: 'ContenuPrivé' });
    const entry = await env.deps.prisma.auditLog.findFirstOrThrow({ where: { action: 'profile.updated' } });
    expect(entry).toMatchObject({ category: 'SYSTEM', actorDiscordId: me.id, targetId: me.id });
    expect(entry.details).toEqual({ fields: ['robPseudo', 'bio'] });
    expect(JSON.stringify(entry)).not.toContain('SecretPseudo');
    expect(JSON.stringify(entry)).not.toContain('ContenuPrivé');
  });

  it('retrait de profile.update pendant la session : la modification suivante est refusée ; Discord injoignable => 503 et rien n’est écrit', async () => {
    const me = await member(env, 'moi', [R.PROFILE]);
    env.fake.down = true;
    env.advance(11_000);
    expect((await patch(me.session, { bio: 'hors ligne' })).status).toBe(503);
    env.fake.down = false;
    expect((await row(me.id)).bio).toBeNull();
    env.fake.members.get(me.id)!.roles = [];
    env.advance(11_000);
    expect((await patch(me.session, { bio: 'trop tard' })).status).toBe(403);
    expect((await row(me.id)).bio).toBeNull();
  });
});
