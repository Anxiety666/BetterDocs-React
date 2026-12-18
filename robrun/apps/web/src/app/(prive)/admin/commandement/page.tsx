import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { CommandSettingsAdmin } from '@/components/command/command-settings-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Réglages du COMMAND CENTER' };

export default async function CommandSettingsPage() {
  const ctx = await requireRoute('/admin/commandement');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/commandement"
      title="Réglages du COMMAND CENTER"
      subtitle="Quelques limites simples pour garder les opérations lisibles : places par défaut, inscriptions ouvertes en même temps, séries et escouades."
    >
      <AdminGuide
        purpose="Fixer les limites qui gardent le calendrier et les équipes lisibles."
        effect="Les nouvelles opérations, séries et escouades respectent ces limites. Rien d’existant n’est modifié ni supprimé."
        safety="Aucune limite ne donne de droit sur le site ni de rôle Discord. Chaque changement est inscrit au journal d’audit."
        actions={[{ label: 'Ouvrir le COMMAND CENTER', href: '/commandement' }]}
      />
      <CommandSettingsAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
