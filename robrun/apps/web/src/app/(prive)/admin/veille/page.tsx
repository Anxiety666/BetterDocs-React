import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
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
      <AdminGuide
        purpose="Surveiller les changements des données du jeu et décider de les publier ou non."
        effect="Chaque différence détectée devient un brouillon que vous comparez à l’ancienne version avant de valider."
        safety="Rien n’est jamais publié automatiquement ; vos corrections manuelles sont conservées."
        actions={[{ label: 'Voir ZOBIUM LIVE', href: '/live' }]}
      />
      <LiveAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
