import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { DeparturesAdmin } from '@/components/departures-admin';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Départ collectif du clan' };

export default async function DeparturesAdminPage() {
  const ctx = await requireRoute('/admin/depart-collectif');
  const roles = await getDeps().prisma.discordRole.findMany({
    where: { deletedAt: null },
    orderBy: [{ position: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true },
  });
  return (
    <AppShell
      ctx={ctx}
      current="/admin/depart-collectif"
      title="Départ collectif du clan"
      subtitle="Planifiez le prochain départ du clan : date, heure, serveur, rappels et publication sur Discord."
    >
      <AdminGuide
        purpose="Planifier le prochain départ du clan vers un nouveau serveur : date, heure, serveur, rappels."
        effect="Le départ devient une opération avec inscriptions ; les membres sont prévenus sur Discord si la date change."
        safety="Planifier ne lance jamais de Wipe et ne touche ni aux finances, ni aux sessions, ni aux rôles."
        actions={[{ label: 'Voir les opérations', href: '/operations' }]}
      />
      <DeparturesAdmin csrfToken={ctx.csrfToken} roles={roles} />
    </AppShell>
  );
}
