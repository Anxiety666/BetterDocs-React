import { AppShell } from '@/components/app-shell';
import { IntelCenter } from '@/components/intel-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Renseignements' };

export default async function IntelPage() {
  const ctx = await requireRoute('/renseignements');
  return (
    <AppShell
      ctx={ctx}
      current="/renseignements"
      title="Renseignements"
      subtitle="Le jeu en un coup d’œil : joueurs connectés, serveurs, serveur du clan, Wipe estimé et actualités. Chaque information cite sa source et sa date."
    >
      <IntelCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
