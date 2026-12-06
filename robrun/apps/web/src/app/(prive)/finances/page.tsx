import { AppShell } from '@/components/app-shell';
import { FinanceDashboard } from '@/components/finance-dashboard';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Finances du clan' };

export default async function FinancesPage() {
  const ctx = await requireRoute('/finances');
  return (
    <AppShell
      ctx={ctx}
      current="/finances"
      title="Finances du clan"
      subtitle="Argent virtuel rapporté par les membres et dépensé pour eux : bilan, ratio de rentabilité, meilleurs contributeurs."
    >
      <FinanceDashboard csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
