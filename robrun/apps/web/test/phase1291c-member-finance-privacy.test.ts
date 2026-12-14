import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { handleMemberContributions, handleRecordContribution } from '@/server/handlers/contributions';
import { handleGetMember } from '@/server/handlers/members';
import { C, call, iso, json, member, newKey, request, setupPhase3, type Env } from './phase3-helpers';

/**
 * Phase 12.9.1 — la fiche d'un membre ne montre aucun montant financier à qui n'a pas les droits financiers.
 * Deux couches : l'API de la fiche (`/api/members/{id}`) ne contient jamais de montant, et l'API des contributions
 * refuse (403, sans montant dans la réponse) ; la page n'affiche le panneau que si un droit financier est détenu.
 */
let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
});

const AMOUNT = '987654321';

async function scene() {
  const cap = await member(env, 'capitaine', [C.CAPITAINE]);
  const donor = await member(env, 'donateur', [C.MEMBRE]);
  const donorId = (await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: donor.id } })).id;
  const created = await handleRecordContribution(
    env.deps,
    request(`/api/contributions/members/${donorId}`, {
      method: 'POST',
      ...call(cap.session),
      body: { amount: AMOUNT, contributedAt: iso(new Date(env.deps.now().getTime() - 86_400_000)), idempotencyKey: newKey() },
    }),
    donorId,
  );
  expect(created.status).toBe(201);
  return { donorId };
}

describe('fiche membre — aucune donnée financière sans droit financier', () => {
  it('sans permission financière : la fiche ne contient aucun montant et l’API des contributions refuse (403)', async () => {
    const { donorId } = await scene();
    // rôle de test avec members.view SEUL : la fiche est lisible, mais aucun droit financier
    const R_DIR = '730000000000000001';
    env.fake.addRole(R_DIR, 'Annuaire', 5);
    await env.deps.prisma.discordRole.create({ data: { id: R_DIR, name: 'Annuaire', position: 5 } });
    await env.deps.prisma.rolePermission.create({ data: { roleId: R_DIR, permission: 'members.view' } });
    const viewer = await member(env, 'lecteur', [R_DIR]);

    const fiche = await handleGetMember(env.deps, request(`/api/members/${donorId}`, { ...call(viewer.session) }), donorId);
    const txt = await fiche.text();
    expect(fiche.status).toBe(200); // la fiche existe bel et bien : l’absence de montant n’est pas un 403 déguisé
    expect(txt).not.toContain(AMOUNT);
    expect(txt.toLowerCase()).not.toMatch(/"(amount|total|balance|contributions?)"/);

    const fin = await handleMemberContributions(
      env.deps,
      request(`/api/contributions/members/${donorId}`, { ...call(viewer.session) }),
      donorId,
    );
    expect(fin.status).toBe(403);
    expect(await fin.text()).not.toContain(AMOUNT);
  });

  it('avec un droit financier : le montant est bien disponible (le garde ne bloque pas à tort)', async () => {
    const { donorId } = await scene();
    const cap = await member(env, 'capitaine2', [C.CAPITAINE]);
    const res = await handleMemberContributions(
      env.deps,
      request(`/api/contributions/members/${donorId}`, { ...call(cap.session) }),
      donorId,
    );
    expect(res.status).toBe(200);
    const body = await json<{ summary?: { total: string } }>(res);
    expect(body.summary?.total).toBe(AMOUNT);
  });

  it('la page profil ne rend le panneau de contributions que derrière un droit financier', () => {
    const src = readFileSync(join(__dirname, '../src/app/(prive)/membres/[id]/page.tsx'), 'utf8');
    expect(src).toMatch(/const canContrib = CONTRIBUTION_READ\.some\(\(p\) => ctx\.permissions\.has\(p\)\)/);
    expect(src).toMatch(/\{canContrib && \(\s*<section[^>]*>[\s\S]*?<ContributionsPanel/);
    // aucune autre lecture de montant sur cette page
    expect(src.match(/ContributionsPanel/g)?.length).toBe(2); // import + un seul usage
  });
});
