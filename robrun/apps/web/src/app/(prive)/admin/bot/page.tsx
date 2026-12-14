import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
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
      <AdminGuide
        purpose="Vérifier que le bot Discord est en ligne et que les membres et rôles sont à jour."
        effect="Rien, sauf si vous lancez une synchronisation : elle met à jour la liste des membres et des rôles depuis Discord."
        safety="Discord reste la source de vérité des rôles : une synchronisation ne crée aucun rôle et n’en attribue aucun."
      />
      <BotStatusView csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
