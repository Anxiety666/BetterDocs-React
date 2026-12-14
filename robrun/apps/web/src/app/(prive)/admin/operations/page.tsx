import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { OperationsAdmin } from '@/components/operations-admin';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion des opérations' };

export default async function OperationsAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requireRoute('/admin/operations');
  const roles = await getDeps().prisma.discordRole.findMany({
    where: { deletedAt: null },
    orderBy: [{ position: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true },
  });
  const sp = await searchParams;
  const one = (k: string, max: number): string => {
    const v = sp[k];
    return (typeof v === 'string' ? v : '').slice(0, max);
  };
  const title = one('titre', 120);
  const prefill = title ? { title, objective: one('objectif', 400), description: one('details', 3000) } : undefined;
  return (
    <AppShell
      ctx={ctx}
      current="/admin/operations"
      title="Gestion des opérations"
      subtitle="Créez, modifiez et annulez les opérations du clan, marquez les présences et réglez la publication sur Discord."
    >
      <AdminGuide
        purpose="Créer et modifier les opérations du clan, marquer les présences, régler la publication Discord."
        effect="Une opération publiée est visible des membres ciblés ; les membres inscrits sont prévenus des changements importants."
        safety="Une opération ciblée n’est publiée que dans un salon privé ; une opération n’est publiée sur Discord que si la publication est activée dans le formulaire."
        actions={[{ label: 'Voir les opérations', href: '/operations' }]}
      />
      <OperationsAdmin
        csrfToken={ctx.csrfToken}
        roles={roles}
        can={{ create: ctx.permissions.has('events.create'), manage: ctx.permissions.has('events.manage') }}
        prefill={prefill}
      />
    </AppShell>
  );
}
