import { describe, expect, it } from 'vitest';
import { AUTOMATIONS, buildSampleMessage } from '../src';

/** Revue systématique des 39 automatisations : horaires, fréquences, seuils, bornes et aperçus (phase 12.8). */
describe('phase 12.8 — audit des automatisations', () => {
  it('le catalogue compte 39 automatisations (30 + 9 ajouts SMART AUTOPILOT 13.7.7) aux clés uniques', () => {
    expect(AUTOMATIONS).toHaveLength(39);
    expect(new Set(AUTOMATIONS.map((a) => a.key)).size).toBe(39);
  });

  it.each(AUTOMATIONS.map((a) => [a.key, a] as const))('%s : paramètres par défaut cohérents', (_key, a) => {
    expect(a.label.length).toBeGreaterThan(5);
    expect(a.description.length).toBeGreaterThan(20);
    for (const p of a.params) {
      if (p.type === 'int' || p.type === 'amount') {
        if (typeof p.default === 'number') {
          if (p.min !== undefined) expect(p.default).toBeGreaterThanOrEqual(p.min);
          if (p.max !== undefined) expect(p.default).toBeLessThanOrEqual(p.max);
        }
      }
      if (p.type === 'time') expect(String(p.default)).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      if (p.type === 'weekday') expect(Number(p.default)).toBeGreaterThanOrEqual(1);
    }
  });

  it.each(AUTOMATIONS.map((a) => [a.key, a] as const))('%s : jamais d’envoi en pleine nuit par défaut', (_key, a) => {
    const t = a.params.find((p) => p.type === 'time');
    if (!t) return;
    const hour = Number(String(t.default).slice(0, 2));
    expect(hour).toBeGreaterThanOrEqual(8);
    expect(hour).toBeLessThanOrEqual(21);
  });

  it.each(AUTOMATIONS.map((a) => [a.key, a] as const))('%s : tolérance de retard adaptée à la fréquence', (_key, a) => {
    expect(a.graceMinutes).toBeGreaterThan(0);
    const every = a.params.find((p) => p.name === 'everyMinutes');
    if (every && typeof every.default === 'number' && a.key !== 'game_opening_soon')
      expect(a.graceMinutes).toBeGreaterThanOrEqual(every.default);
    // Un envoi quotidien ou hebdomadaire ne doit pas être rattrapé le lendemain.
    // Les envois mensuels (13.7.7) tolèrent 12 h : jamais rattrapés le lendemain.
    if (a.schedule === 'monthly') expect(a.graceMinutes).toBeLessThanOrEqual(720);
    else if (a.schedule !== 'interval') expect(a.graceMinutes).toBeLessThanOrEqual(360);
  });

  it.each(AUTOMATIONS.map((a) => [a.key, a] as const))('%s : l’aperçu respecte les limites Discord et ne mentionne personne', (_key, a) => {
    const m = buildSampleMessage(a, 'ROB RUN');
    const embed = (m.embeds as { title?: string; description?: string; fields?: unknown[] }[])[0] ?? {};
    expect((embed.title ?? '').length).toBeLessThanOrEqual(256);
    expect((embed.description ?? '').length).toBeLessThanOrEqual(4096);
    expect((embed.fields ?? []).length).toBeLessThanOrEqual(25);
    const all = JSON.stringify(m);
    expect(all).not.toMatch(/@everyone|@here/);
    expect((m.allowed_mentions as { parse?: string[] } | undefined)?.parse ?? []).toEqual([]);
  });
});
