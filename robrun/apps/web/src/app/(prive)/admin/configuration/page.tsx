import { getSiteSettings } from '@robrun/core';
import { AnnouncementDiscordAdmin } from '@/components/announcement-discord-admin';
import { AppShell } from '@/components/app-shell';
import { DiscordCommandsAdmin } from '@/components/discord-commands-admin';
import { FinancialNotificationsAdmin } from '@/components/financial-notifications-admin';
import { SettingsForm } from '@/components/settings-form';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Configuration du site' };

export default async function SettingsPage() {
  const ctx = await requireRoute('/admin/configuration');
  const settings = await getSiteSettings(getDeps().prisma);
  return (
    <AppShell
      ctx={ctx}
      current="/admin/configuration"
      title="Configuration du site"
      subtitle="Identité visuelle, messages et commandes Discord. Chaque modification est journalisée."
    >
      <SettingsForm initial={settings} canManage={ctx.permissions.has('settings.manage')} csrfToken={ctx.csrfToken} />
      <AnnouncementDiscordAdmin csrfToken={ctx.csrfToken} />
      <FinancialNotificationsAdmin csrfToken={ctx.csrfToken} />
      <DiscordCommandsAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
