import { AppShell } from '@/components/app-shell';
import { FinanceGuide } from '@/components/finance-guide';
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
      subtitle="Le bilan de ce que les joueurs ont rapporté au clan et de ce qui a été dépensé pour eux. Ce n’est pas la caisse du clan."
    >
      <div className="space-y-6">
        <FinanceDashboard csrfToken={ctx.csrfToken} canBank={ctx.permissions.has('treasury.view')} />
        <FinanceGuide current="finances" compact />
      </div>
    </AppShell>
  );
}
