import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { WikiTools, type UnlockRow, type VehicleRow, type WeaponRow } from '@/components/wiki/wiki-tools';
import { WikiNav } from '@/components/wiki/wiki-ui';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Outils — Encyclopédie ROB RUN' };

type Data = Record<string, unknown>;
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export default async function WikiToolsPage() {
  const ctx = await requireRoute('/encyclopedie');
  const rows = await getDeps().prisma.knowledgeEntry.findMany({
    where: { status: 'PUBLISHED', kind: { in: ['WEAPON', 'VEHICLE', 'ITEM', 'ARMOR', 'KEY'] } },
    select: { slug: true, kind: true, nameFr: true, nameEn: true, data: true },
    orderBy: { nameEn: 'asc' },
    take: 1000,
  });
  const weapons: WeaponRow[] = [];
  const vehicles: VehicleRow[] = [];
  const unlocks: UnlockRow[] = [];
  for (const r of rows) {
    const d = (r.data ?? {}) as Data;
    const name = r.nameFr ?? r.nameEn;
    if (r.kind === 'WEAPON') {
      const w = (d.weapon ?? {}) as Data;
      weapons.push({
        slug: r.slug,
        name,
        damage: n(w.damage),
        pellets: n(w.pellets),
        cooldownMs: n(w.cooldownMs),
        range: n(w.range),
        magazine: n(w.magazine),
        reloadMs: n(w.reloadMs),
      });
    } else if (r.kind === 'VEHICLE') vehicles.push({ slug: r.slug, name, buy: n(d.buy), sell: n(d.sell) });
    const sh = (d.shipment ?? null) as Data | null;
    const buy = n(d.buy);
    const unlock = sh ? n(sh.price) : null;
    if (buy && unlock) unlocks.push({ slug: r.slug, name, buy, unlock, years: sh ? n(sh.years) : null });
  }
  return (
    <AppShell ctx={ctx} current="/encyclopedie" title="Outils" subtitle="Comparateurs et calculateurs, avec leurs hypothèses affichées">
      <div className="space-y-6">
        <WikiNav active="TOOLS" />
        <WikiTools weapons={weapons} vehicles={vehicles} unlocks={unlocks} />
        <p className="text-sm text-muted">
          Comparateurs avancés, rentabilité, planificateur de braquage, équipement et progression :{' '}
          <Link href="/strategie" className="underline">
            ZOBIUM STRATEGY
          </Link>
          . Pas de carte interactive : aucune coordonnée n’est inventée ni reprise d’une carte protégée (voir l’annuaire des lieux
          documentés).
        </p>
      </div>
    </AppShell>
  );
}
