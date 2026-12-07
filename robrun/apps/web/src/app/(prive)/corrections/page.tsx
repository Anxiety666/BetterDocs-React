import { AppShell } from '@/components/app-shell';
import { CorrectionsView } from '@/components/corrections-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Corrections financières' };

export default async function CorrectionsPage() {
  const ctx = await requireRoute('/corrections');
  return (
    <AppShell
      ctx={ctx}
      current="/corrections"
      title="Corrections financières"
      subtitle="Corriger une erreur de saisie sans rien effacer : aperçu, motif obligatoire, historique complet."
    >
      <CorrectionsView
        csrf={ctx.csrfToken}
        canView={ctx.permissions.has('corrections.view')}
        canApply={ctx.permissions.has('corrections.apply')}
      />
    </AppShell>
  );
}
