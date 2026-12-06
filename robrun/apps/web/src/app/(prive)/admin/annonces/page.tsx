import { AppShell } from '@/components/app-shell';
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
      subtitle="Créez, programmez, ciblez par rôle et archivez les annonces internes. Rien n'est jamais envoyé sur Discord."
    >
      <AnnouncementsAdmin csrfToken={ctx.csrfToken} roles={roles} />
    </AppShell>
  );
}
