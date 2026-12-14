import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { RemindersAdmin } from '@/components/reminders-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Rappels privés' };

export default async function RemindersPage() {
  const ctx = await requireRoute('/admin/rappels');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/rappels"
      title="Rappels privés aux membres"
      subtitle="Invitez par message privé les membres qui n’ont jamais utilisé le site. Chaque membre reçoit un message individuel ; ceux qui refusent ne sont plus relancés."
    >
      <AdminGuide
        purpose="Inviter par message privé les membres qui n’ont jamais ouvert le site."
        effect="Le bot envoie un message individuel à chaque membre sélectionné, un par un."
        safety="Désactivé par défaut ; plafonds quotidiens ; un membre qui refuse ou dont les messages privés sont fermés n’est jamais relancé."
      />
      <RemindersAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
