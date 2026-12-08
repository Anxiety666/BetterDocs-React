import { AppShell } from '@/components/app-shell';
import { AutomationCenter } from '@/components/automation-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Centre d’automatisation' };

export default async function AutomationPage() {
  const ctx = await requireRoute('/admin/automatisation');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/automatisation"
      title="Centre d’automatisation"
      subtitle="Rapports, rappels et alertes publiés par le bot. Tout est désactivé par défaut ; rien n’agit sur l’argent, les rôles ou les sanctions."
    >
      <AutomationCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
