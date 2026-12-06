import { AppShell } from '@/components/app-shell';
import { DashboardView } from '@/components/dashboard-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tableau de bord' };

export default async function DashboardPage() {
  const ctx = await requireRoute('/tableau-de-bord');
  const name = ctx.user.globalName ?? ctx.user.username;
  return (
    <AppShell
      ctx={ctx}
      current="/tableau-de-bord"
      title="Tableau de bord"
      subtitle={`Bienvenue, ${name}. Voici les informations auxquelles votre accès vous donne droit.`}
    >
      <DashboardView csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
