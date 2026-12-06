import { AppShell } from '@/components/app-shell';
import { BotStatusView } from '@/components/bot-status-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Bot et synchronisation' };

export default async function BotPage() {
  const ctx = await requireRoute('/admin/bot');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/bot"
      title="Bot et synchronisation"
      subtitle="État du bot Discord et de la synchronisation des membres et des rôles."
    >
      <BotStatusView csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
