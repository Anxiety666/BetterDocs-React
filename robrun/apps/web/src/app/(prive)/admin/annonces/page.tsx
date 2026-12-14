import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { AnnouncementsAdmin } from '@/components/announcements-admin';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion des annonces' };

export default async function AnnouncementsAdminPage() {
  const ctx = await requireRoute('/admin/annonces');
  const roles = await getDeps().prisma.discordRole.findMany({
    where: { deletedAt: null },
    orderBy: [{ position: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, color: true },
  });
  return (
    <AppShell
      ctx={ctx}
      current="/admin/annonces"
      title="Gestion des annonces"
      subtitle="Créez, programmez, ciblez par rôle et archivez les annonces. Publication sur Discord facultative, par le bot, dans le salon configuré."
    >
      <AdminGuide
        purpose="Écrire les annonces du clan, les programmer, les cibler par rôle et les archiver."
        effect="Une annonce apparaît sur le site à sa date de publication ; si vous l’avez demandé, le bot la publie aussi dans le salon Discord configuré."
        safety="Une annonce ciblée n’est jamais envoyée dans un salon visible par des personnes non ciblées ; rien n’est publié sur Discord sans votre demande."
        actions={[{ label: 'Voir le fil des annonces', href: '/annonces' }]}
      />
      <AnnouncementsAdmin csrfToken={ctx.csrfToken} roles={roles} />
    </AppShell>
  );
}
