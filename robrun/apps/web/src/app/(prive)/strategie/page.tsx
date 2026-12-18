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
  // Comparaison partageable : `cmp=a,b,c` (ou `ajout=a`) ; seuls des identifiants de fiche valides sont gardés, le reste est ignoré côté client.
  const rawPicks = [sp.cmp, sp.ajout].flatMap((v) => (typeof v === 'string' ? v.slice(0, 300).split(',') : []));
  const picks = rawPicks.filter((x) => /^[a-z0-9][a-z0-9._-]{0,100}$/.test(x)).slice(0, 4);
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
        csrfToken={ctx.permissions.has('events.create') || ctx.permissions.has('events.update') ? ctx.csrfToken : undefined}
        initial={{
          tab: one('onglet') ?? (picks.length > 0 ? 'armes' : undefined),
          budget: one('budget'),
          style: one('style'),
          weapons: picks,
        }}
      />
    </AppShell>
  );
}
