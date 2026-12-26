import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { ModerationCenter } from '@/components/moderation-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Centre de modération' };

export default async function ModerationPage() {
  const ctx = await requireRoute('/admin/moderation');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/moderation"
      title="Centre de modération"
      subtitle="Un espace distinct du centre de messagerie : chaque sanction demande une confirmation, respecte la hiérarchie des rôles et est attribuée à l’administrateur responsable."
    >
      <AdminGuide
        purpose="Consulter les signalements internes, avertir, exclure temporairement, expulser ou bannir un membre, et relire l’historique des sanctions."
        effect="Les exclusions, expulsions et bannissements sont appliqués sur Discord par le bot, avec votre nom dans le journal officiel du serveur. Un avertissement reste interne au site."
        safety="Il faut le droit Discord correspondant (vous ET le bot), un rôle strictement supérieur à celui de la cible, un motif et une confirmation. Aucun droit n’est jamais accordé automatiquement."
      />
      <ModerationCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
