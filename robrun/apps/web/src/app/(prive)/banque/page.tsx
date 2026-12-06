import { AppShell } from '@/components/app-shell';
import { BankView } from '@/components/bank-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Banque du clan' };

export default async function BankPage() {
  const ctx = await requireRoute('/banque');
  return (
    <AppShell
      ctx={ctx}
      current="/banque"
      title="Banque du clan"
      subtitle="Trésorerie centralisée : solde calculé à partir des opérations saisies, recettes et dépenses collectives, rapprochement avec le jeu."
    >
      <BankView csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
