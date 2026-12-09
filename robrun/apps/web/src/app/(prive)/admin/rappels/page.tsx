import { AppShell } from '@/components/app-shell';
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
      <RemindersAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
