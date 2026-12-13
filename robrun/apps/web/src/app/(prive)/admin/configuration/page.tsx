import { getSiteSettings } from '@robrun/core';
import { AnnouncementDiscordAdmin } from '@/components/announcement-discord-admin';
import { AppShell } from '@/components/app-shell';
import { DiscordCommandsAdmin } from '@/components/discord-commands-admin';
import { FinancialNotificationsAdmin } from '@/components/financial-notifications-admin';
import { SettingsForm } from '@/components/settings-form';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
const SECTIONS: [string, string][] = [
  ['identite', 'Identité du site'],
  ['annonces', 'Annonces sur Discord'],
  ['finances', 'Dépôts et retraits'],
  ['commandes', 'Commandes du bot'],
];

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
      <nav aria-label="Sur cette page" className="mb-6 flex flex-wrap gap-2 text-sm">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="btn flex min-h-11 items-center lg:min-h-9">
            {label}
          </a>
        ))}
      </nav>
      <div className="space-y-8">
        <div id="identite" className="scroll-mt-20">
          <SettingsForm initial={settings} canManage={ctx.permissions.has('settings.manage')} csrfToken={ctx.csrfToken} />
        </div>
        <div id="annonces" className="scroll-mt-20">
          <AnnouncementDiscordAdmin csrfToken={ctx.csrfToken} />
        </div>
        <div id="finances" className="scroll-mt-20">
          <FinancialNotificationsAdmin csrfToken={ctx.csrfToken} />
        </div>
        <div id="commandes" className="scroll-mt-20">
          <DiscordCommandsAdmin csrfToken={ctx.csrfToken} />
        </div>
      </div>
    </AppShell>
  );
}
