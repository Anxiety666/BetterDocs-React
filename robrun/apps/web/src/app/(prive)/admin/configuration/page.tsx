import { getSiteSettings } from '@robrun/core';
import { AnnouncementDiscordAdmin } from '@/components/announcement-discord-admin';
import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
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
      <AdminGuide
        purpose="Régler l’identité du site (nom, logo, couleur), les annonces sur Discord, les notifications financières et les commandes du bot."
        effect="Un réglage enregistré s’applique tout de suite à tous les membres ; chaque modification est journalisée."
        safety="Aucun secret ni jeton n’est modifiable ici ; les notifications financières n’utilisent que des salons réservés aux rôles autorisés."
        actions={[
          { label: 'Identité du site', href: '#identite' },
          { label: 'Annonces sur Discord', href: '#annonces' },
          { label: 'Dépôts et retraits', href: '#finances' },
          { label: 'Commandes du bot', href: '#commandes' },
        ]}
      />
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
