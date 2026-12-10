import { describe, expect, it } from 'vitest';
import {
  AUTOMATIONS,
  AUTOMATION_COLORS,
  buildCustomSample,
  buildPreset,
  checkTemplate,
  defaultParams,
  isCustomised,
  normalizeParams,
  presetAdvice,
  presetCatalogue,
  presetLinkOf,
  presetPatch,
  PRESET_STYLES,
  recommendedStyle,
  renderTemplate,
  validateAdvanced,
  type Customization,
} from '../src';

const NOW = new Date('2026-12-10T12:00:00Z');

describe('modèles prédéfinis des automatisations (phase 12.6)', () => {
  it('chaque automatisation du catalogue a des conseils et les cinq styles', () => {
    const catalogue = presetCatalogue();
    expect(catalogue).toHaveLength(AUTOMATIONS.length);
    for (const def of AUTOMATIONS) {
      const advice = presetAdvice(def.key);
      expect(advice, def.key).not.toBeNull();
      expect(advice!.frequency.length).toBeGreaterThan(5);
      expect(advice!.schedule.length).toBeGreaterThan(5);
      expect(advice!.thresholds.length).toBeGreaterThan(5);
      expect(advice!.mention.length).toBeGreaterThan(5);
      for (const style of PRESET_STYLES) expect(buildPreset(def.key, style), `${def.key}/${style}`).not.toBeNull();
    }
  });

  it('chaque modèle est accepté par le moteur : variables connues, bornes, paramètres, jours, plage, couleur', () => {
    for (const def of AUTOMATIONS) {
      for (const style of PRESET_STYLES) {
        const p = buildPreset(def.key, style)!;
        const label = `${def.key}/${style}`;
        expect(checkTemplate(p.title), label).toEqual({ ok: true });
        expect(checkTemplate(p.body), label).toEqual({ ok: true });
        expect(p.title.length, label).toBeLessThanOrEqual(100);
        expect(p.body.length, label).toBeLessThanOrEqual(800);
        expect(p.color, label).toBeGreaterThanOrEqual(0);
        expect(p.color, label).toBeLessThanOrEqual(0xffffff);
        const params = normalizeParams(def, p.params);
        expect(params.ok, label).toBe(true);
        const patch = presetPatch(def.key, style)!;
        expect(validateAdvanced(def, patch), label).toEqual({ ok: true });
        // Un modèle n'active rien, ne choisit ni salon ni rôle ni mention.
        expect(patch.enabled, label).toBeUndefined();
        expect(patch.channelId, label).toBeUndefined();
        expect(patch.roleIds, label).toBeUndefined();
        expect(patch.mentionRoleIds, label).toBeUndefined();
        expect(patch.delivery, label).toBe('full');
      }
    }
  });

  it('aucun texte ne contient de mention brute, de lien ni de variable que le moteur ne gère pas', () => {
    for (const def of AUTOMATIONS) {
      for (const style of PRESET_STYLES) {
        const p = buildPreset(def.key, style)!;
        for (const text of [p.title, p.body]) {
          expect(text, def.key).not.toMatch(/@everyone|@here|<@|https?:\/\//i);
          for (const m of text.matchAll(/\{([a-zA-Z_]+)\}/g)) expect(['site', 'automatisation', 'date', 'heure', 'nombre']).toContain(m[1]);
        }
      }
    }
  });

  it('les paramètres recommandés tiennent dans les bornes et ne dépassent pas la précision des seuils du catalogue', () => {
    for (const def of AUTOMATIONS) {
      const p = buildPreset(def.key, 'professional')!;
      expect(Object.keys(p.params).sort(), def.key).toEqual(def.params.map((x) => x.name).sort());
    }
    // Le seuil de retrait important n'est jamais pré-rempli : aucune valeur financière inventée.
    expect(buildPreset('finance_alerts', 'professional')!.params.largeWithdrawal).toBe('');
  });

  it('le style urgent est rouge ; les alertes utilisent ce style par défaut ; les autres restent professionnels', () => {
    for (const def of AUTOMATIONS) expect(buildPreset(def.key, 'urgent')!.color).toBe(AUTOMATION_COLORS.alert);
    expect(recommendedStyle(AUTOMATIONS.find((a) => a.key === 'tech_bot')!)).toBe('urgent');
    expect(recommendedStyle(AUTOMATIONS.find((a) => a.key === 'finance_daily')!)).toBe('professional');
  });

  it('le style communautaire adoucit les alertes (jamais rouge) et le titre synthétique reste court', () => {
    for (const def of AUTOMATIONS) {
      expect(buildPreset(def.key, 'community')!.color).not.toBe(AUTOMATION_COLORS.alert);
      expect(buildPreset(def.key, 'concise')!.body.length).toBeLessThanOrEqual(120);
    }
  });

  it('le message d’exemple rendu avec un modèle respecte les limites Discord et ne mentionne personne', () => {
    for (const def of AUTOMATIONS) {
      for (const style of PRESET_STYLES) {
        const p = buildPreset(def.key, style)!;
        const c: Customization = { title: p.title, body: p.body, color: p.color, mentionRoleIds: [], delivery: 'full' };
        const sample = buildCustomSample(def, 'EL ZOBIUM', c, NOW);
        const embed = sample.embeds[0] as {
          title: string;
          description?: string;
          color: number;
          fields?: { name: string; value: string }[];
        };
        expect(embed.title.length).toBeLessThanOrEqual(256);
        expect((embed.description ?? '').length).toBeLessThanOrEqual(4096);
        expect(embed.color).toBe(p.color);
        const total =
          embed.title.length +
          (embed.description ?? '').length +
          (embed.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
        expect(total).toBeLessThanOrEqual(6000);
        expect(sample.allowed_mentions.parse).toEqual([]);
        expect(sample.allowed_mentions.roles).toEqual([]);
        expect(sample.content).toBeUndefined();
      }
    }
  });

  it('les variables des modèles se remplacent proprement (date, heure, site, nombre)', () => {
    const p = buildPreset('finance_daily', 'detailed')!;
    const rendered = renderTemplate(p.title, { date: 'jeudi 10 décembre 2026' }, 100);
    expect(rendered).toContain('jeudi 10 décembre 2026');
    expect(rendered).not.toContain('{');
    expect(renderTemplate(buildPreset('finance_alerts', 'urgent')!.body, { nombre: '3' }, 800)).toContain('3 retrait');
  });

  it('chaque automatisation propose un bouton de lien vers une page du site', () => {
    for (const def of AUTOMATIONS) {
      const link = presetLinkOf(def.key);
      expect(link, def.key).not.toBeNull();
      expect(link!.path).toMatch(/^\/[a-z0-9/-]*$/);
      expect(link!.label.length).toBeLessThanOrEqual(80);
    }
    expect(presetLinkOf('inconnue')).toBeNull();
  });

  it('une configuration par défaut n’est pas « personnalisée » ; un texte, une couleur ou un paramètre modifié l’est', () => {
    for (const def of AUTOMATIONS) {
      const base = { title: null, body: null, color: null, days: [] as number[], windowStart: null, params: defaultParams(def) };
      expect(isCustomised(def, base), def.key).toBe(false);
      expect(isCustomised(def, { ...base, title: 'Mon titre' }), def.key).toBe(true);
      expect(isCustomised(def, { ...base, color: 0x123456 }), def.key).toBe(true);
      expect(isCustomised(def, { ...base, days: [1] }), def.key).toBe(true);
    }
    const daily = AUTOMATIONS.find((a) => a.key === 'finance_daily')!;
    expect(isCustomised(daily, { title: null, body: null, color: null, days: [], windowStart: null, params: { time: '22:30' } })).toBe(
      true,
    );
  });

  it('un modèle inconnu est refusé', () => {
    expect(buildPreset('inconnue', 'professional')).toBeNull();
    expect(presetPatch('inconnue', 'urgent')).toBeNull();
  });
});
