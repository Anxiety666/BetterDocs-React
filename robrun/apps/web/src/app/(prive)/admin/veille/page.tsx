import { AppShell } from '@/components/app-shell';
import { LiveAdmin } from '@/components/academy/live-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Veille des données du jeu' };

export default async function LiveAdminPage() {
  const ctx = await requireRoute('/admin/veille');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/veille"
      title="Veille des données du jeu"
      subtitle="ZOBIUM LIVE : détecter les changements, comparer l’ancien et le nouveau, valider avant toute publication."
    >
      <LiveAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
