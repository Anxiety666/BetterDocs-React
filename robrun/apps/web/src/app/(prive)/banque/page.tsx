import { AppShell } from '@/components/app-shell';
import { FinanceGuide } from '@/components/finance-guide';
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
      title="Banque et trésorerie"
      subtitle="La caisse commune du clan : recettes, décaissements et solde calculé par le site (pas le solde réel du jeu)."
    >
      <div className="space-y-6">
        <FinanceGuide current="bank" compact />
        <BankView csrfToken={ctx.csrfToken} />
      </div>
    </AppShell>
  );
}
