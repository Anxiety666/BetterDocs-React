import { AppShell } from '@/components/app-shell';
import { OperationsAdmin } from '@/components/operations-admin';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion des opérations' };

export default async function OperationsAdminPage() {
  const ctx = await requireRoute('/admin/operations');
  const roles = await getDeps().prisma.discordRole.findMany({
    where: { deletedAt: null },
    orderBy: [{ position: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true },
  });
  return (
    <AppShell
      ctx={ctx}
      current="/admin/operations"
      title="Gestion des opérations"
      subtitle="Créez, modifiez et annulez les opérations du clan, marquez les présences et réglez la publication sur Discord."
    >
      <OperationsAdmin
        csrfToken={ctx.csrfToken}
        roles={roles}
        can={{ create: ctx.permissions.has('events.create'), manage: ctx.permissions.has('events.manage') }}
      />
    </AppShell>
  );
}
