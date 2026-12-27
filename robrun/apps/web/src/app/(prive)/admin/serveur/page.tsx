import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { ServerManager } from '@/components/server-manager/shell';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'DISCORD SERVER MANAGER' };

export default async function ServerManagerPage() {
  const ctx = await requireRoute('/admin/serveur');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/serveur"
      title="DISCORD SERVER MANAGER"
      subtitle="Rôles, salons, accueil, tickets, recrutement, vocal temporaire, statistiques et sauvegardes du serveur Discord."
    >
      <AdminGuide
        purpose="Organiser le serveur Discord depuis le site : rôles, salons, accueil, tickets, recrutement, salons vocaux temporaires, statistiques et sauvegardes de la structure."
        effect="Les modifications sont appliquées sur Discord par le bot, uniquement quand l’interrupteur général est activé ; chaque action est attribuée à son auteur dans le journal."
        safety="Vos droits Discord ET ceux du bot sont revérifiés à chaque action ; le droit Administrateur n’est jamais accordé, les rôles et salons protégés sont intouchables, rien n’est supprimé par une restauration."
      />
      <ServerManager csrf={ctx.csrfToken} />
    </AppShell>
  );
}
