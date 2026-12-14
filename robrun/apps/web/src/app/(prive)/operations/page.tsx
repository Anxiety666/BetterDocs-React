import { AppShell } from '@/components/app-shell';
import { OperationsView } from '@/components/operations-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Opérations' };

export default async function OperationsPage() {
  const ctx = await requireRoute('/operations');
  return (
    <AppShell ctx={ctx} current="/operations" title="Opérations" subtitle="Les rendez-vous du clan : quand, pour quoi faire, et qui vient.">
      <OperationsView
        csrfToken={ctx.csrfToken}
        canRespond={ctx.permissions.has('events.respond')}
        canHistory
        canStrategy={ctx.permissions.has('wiki.view')}
      />
    </AppShell>
  );
}
