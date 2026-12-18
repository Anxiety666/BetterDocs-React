import { progression } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { ProgressionApp, type Overview } from '@/components/progression/progression-app';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'PROGRESSION' };

export default async function ProgressionPage({ searchParams }: { searchParams: Promise<{ vue?: string; onglet?: string }> }) {
  const ctx = await requireRoute('/progression');
  const { prisma } = getDeps();
  const { vue, onglet } = await searchParams;
  const overview = await progression.getOverview(prisma, {
    userId: ctx.user.id,
    canFinance: ctx.permissions.has('contributions.view'),
  });
  return (
    <AppShell
      ctx={ctx}
      current="/progression"
      title="PROGRESSION"
      variant="compact"
      subtitle="Niveau, trophées, défis et objectifs du clan. Tout est calculé à partir de vos activités réelles sur la plateforme."
    >
      <ProgressionApp initial={overview as unknown as Overview} csrfToken={ctx.csrfToken} initialTab={vue ?? onglet} />
    </AppShell>
  );
}
