import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DISCORD_REF_SPECS, buildMigrationPlan, parseMapping } from '../src';

const schema = readFileSync(join(__dirname, '../../db/prisma/schema.prisma'), 'utf8');

describe('plan de changement de serveur Discord', () => {
  it('chaque colonne listée existe dans le schéma Prisma', () => {
    for (const s of DISCORD_REF_SPECS) {
      const m = new RegExp(`model ${s.table} \\{[\\s\\S]*?\\n\\}`).exec(schema);
      expect(m, s.table).not.toBeNull();
      expect(m?.[0], `${s.table}.${s.column}`).toMatch(new RegExp(`\\n\\s+${s.column}\\s`));
    }
  });
  it('aucune colonne d’identifiant Discord du schéma n’est oubliée', () => {
    const found: string[] = [];
    let model = '';
    for (const line of schema.split('\n')) {
      const mm = /^model (\w+)/.exec(line);
      if (mm) model = mm[1] ?? '';
      const c = /^\s+(\w*(?:channelId|ChannelId|roleId|RoleId|roleIds|RoleIds|mentionRoleId))\s+String/.exec(line);
      if (c && c[1]) found.push(`${model}.${c[1]}`);
    }
    const listed = new Set(DISCORD_REF_SPECS.map((s) => `${s.table}.${s.column}`));
    expect(found.filter((f) => !listed.has(f))).toEqual([]);
  });
  it('compte correspondances et identifiants sans correspondance, valide le fichier', () => {
    const spec = DISCORD_REF_SPECS.find((s) => s.table === 'WipeSettings')!;
    const old = '111111111111111111';
    const plan = buildMigrationPlan(
      [
        {
          spec,
          ids: new Map([
            [old, 2],
            ['222222222222222222', 1],
          ]),
        },
      ],
      parseMapping({ channels: { [old]: '333333333333333333' } }),
    );
    expect(plan[0]).toMatchObject({ distinctIds: 2, occurrences: 3, mapped: 1, unmapped: ['222222222222222222'] });
    expect(() => parseMapping({ roles: { abc: '1' } })).toThrow();
  });
});
