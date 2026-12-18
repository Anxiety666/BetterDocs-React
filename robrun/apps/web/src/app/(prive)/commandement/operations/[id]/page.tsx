import { AppShell } from '@/components/app-shell';
import { OperationPlan } from '@/components/command/operation-plan';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Opération · COMMAND CENTER' };

export default async function CommandOperationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRoute('/commandement');
  const { id } = await params;
  return (
    <AppShell ctx={ctx} current="/commandement" title="Opération" subtitle="Briefing, préparation, équipe et débriefing.">
      <OperationPlan
        id={id}
        csrfToken={ctx.csrfToken}
        canRespond={ctx.permissions.has('events.respond')}
        canCreate={ctx.permissions.has('events.create')}
        canFinance={ctx.permissions.has('contributions.view')}
      />
    </AppShell>
  );
}
