import { AppShell } from '@/components/app-shell';
import { SessionsView } from '@/components/sessions-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sessions de jeu' };

export default async function SessionsPage() {
  const ctx = await requireRoute('/sessions');
  return (
    <AppShell
      ctx={ctx}
      current="/sessions"
      title="Sessions de jeu"
      subtitle="Chaque changement de serveur ouvre une nouvelle session. Les anciennes sont conservées en lecture seule."
    >
      <SessionsView csrf={ctx.csrfToken} />
    </AppShell>
  );
}
