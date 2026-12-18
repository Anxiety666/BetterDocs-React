import { AppShell } from '@/components/app-shell';
import { OperationWizard } from '@/components/command/operation-wizard';
import { requirePage } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Nouvelle opération · COMMAND CENTER' };

export default async function NewOperationPage({ searchParams }: { searchParams: Promise<{ copie?: string }> }) {
  const ctx = await requirePage(['events.view', 'events.create']);
  const { copie } = await searchParams;
  const id = copie && /^[a-z0-9]{20,32}$/.test(copie) ? copie : undefined;
  return (
    <AppShell
      ctx={ctx}
      current="/commandement"
      title="Nouvelle opération"
      subtitle="Sept étapes courtes : type, modèle, date, équipe, équipement, briefing, publication."
    >
      <OperationWizard csrfToken={ctx.csrfToken} copyFrom={id} canUpdate={ctx.permissions.has('events.update')} />
    </AppShell>
  );
}
