import { loadStrategyData } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { StrategyHub } from '@/components/strategy/strategy-hub';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ZOBIUM STRATEGY' };

export default async function StrategyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireRoute('/strategie');
  const data = await loadStrategyData(getDeps().prisma);
  const sp = await searchParams;
  const one = (k: string): string | undefined => (typeof sp[k] === 'string' ? sp[k].slice(0, 20) : undefined);
  return (
    <AppShell
      ctx={ctx}
      current="/strategie"
      title="ZOBIUM STRATEGY"
      subtitle="Comparez, chiffrez et planifiez. Chaque calcul affiche ses hypothèses ; une donnée absente reste absente."
    >
      <StrategyHub
        data={data}
        canPlanOperation={ctx.permissions.has('events.create')}
        initial={{ tab: one('onglet'), budget: one('budget'), style: one('style') }}
      />
    </AppShell>
  );
}
