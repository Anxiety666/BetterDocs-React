import { AppShell } from '@/components/app-shell';
import { NotificationsCenter } from '@/components/notifications-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const ctx = await requireRoute('/notifications');
  return (
    <AppShell
      ctx={ctx}
      current="/notifications"
      title="Notifications"
      subtitle="Ce qui vous concerne sur le site, au même endroit. Rien n’est envoyé sur Discord ni sur votre téléphone depuis cette page."
    >
      <NotificationsCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
