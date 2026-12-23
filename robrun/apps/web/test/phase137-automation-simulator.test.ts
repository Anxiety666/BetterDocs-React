import { beforeEach, describe, expect, it } from 'vitest';
import { handleSimulateAutomation } from '@/server/handlers/automation';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, type Env, type LoginResult } from './helpers';
import { R, member, setupPhase2 } from './phase2-helpers';

/** PHASE 13.7 — simulateur d'automatisation : lecture seule, droit `automation.view`, aucun envoi. */
const CH = '840000000000000002';
const KEY = 'finance_weekly';
const db = () => testPrisma();
let env: Env;
let founder: LoginResult;
const opt = (s: LoginResult) => ({ cookie: s.cookie!, csrf: s.csrf! });
const sim = (key: string, s: LoginResult | null) =>
  handleSimulateAutomation(env.deps, request(`/api/admin/automation/${key}/simulate`, s ? opt(s) : {}), key);

/** Une exécution naît PENDING (règle de la base), puis passe à SENT avec son message. */
async function sentRun(automationKey: string, runKey: string, scheduledFor: Date, sentAt: Date | null, nonce: string) {
  await db().automationRun.create({ data: { automationKey, runKey, scheduledFor, nonce } });
  if (sentAt) await db().automationRun.update({ where: { runKey }, data: { status: 'SENT', messageId: '850000000000000001', sentAt } });
}

beforeEach(async () => {
  env = await setupPhase2();
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  founder = await login(env, OWNER_ID);
});

describe('13.7 — simulateur d’automatisation', () => {
  it('401 sans session, 404 pour une clé inconnue', async () => {
    expect((await sim(KEY, null)).status).toBe(401);
    expect((await sim('inconnue_x', founder)).status).toBe(404);
  });

  it('désactivée par défaut : verdict « disabled », prochaines occurrences listées, aucune écriture', async () => {
    const before = await db().automationRun.count();
    const res = await sim(KEY, founder);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      verdict: string;
      enabled: boolean;
      occurrences: { outcome: string }[];
      channelUsage: { limit: number };
    };
    expect(body.enabled).toBe(false);
    expect(body.verdict).toBe('disabled');
    expect(body.occurrences.length).toBeGreaterThan(0);
    expect(body.channelUsage.limit).toBe(10);
    expect(await db().automationRun.count()).toBe(before);
  });

  it('activée avec salon : prête ; une occurrence déjà traitée = doublon évité ; salon saturé = bloquée', async () => {
    await db().automationConfig.upsert({
      where: { key: KEY },
      create: { key: KEY, enabled: true, channelId: CH },
      update: { enabled: true, channelId: CH },
    });
    const ready = (await (await sim(KEY, founder)).json()) as {
      verdict: string;
      occurrences: { at: string; runKey: string; outcome: string }[];
    };
    expect(ready.verdict).toBe('ready');
    const first = ready.occurrences[0]!;
    expect(first.outcome).toBe('planned');
    await sentRun(KEY, first.runKey, new Date(first.at), new Date(first.at), 'sim-test-nonce-0001');
    const again = (await (await sim(KEY, founder)).json()) as { occurrences: { runKey: string; outcome: string }[] };
    expect(again.occurrences.find((o) => o.runKey === first.runKey)?.outcome).toBe('already');

    // 10 envois réussis dans l'heure sur ce salon : plafond anti-spam atteint.
    for (let i = 0; i < 10; i++)
      await sentRun(KEY, `sim-spam-${i}`, new Date(), new Date(), `sim-spam-nonce-${String(i).padStart(4, '0')}`);
    const full = (await (await sim(KEY, founder)).json()) as { verdict: string; checks: { code: string; ok: boolean }[] };
    expect(full.verdict).toBe('blocked');
    expect(full.checks.find((c) => c.code === 'spam')?.ok).toBe(false);
  });

  it('un membre sans automation.view reçoit 403', async () => {
    const m = await member(env, 'simple', [R.PROFILE]);
    expect((await sim(KEY, m.session)).status).toBe(403);
  });
});
