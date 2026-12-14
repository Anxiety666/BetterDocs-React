import { AppShell } from '@/components/app-shell';
import { LiveCenter } from '@/components/live-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ZOBIUM LIVE' };

export default async function LivePage() {
  const ctx = await requireRoute('/live');
  return (
    <AppShell
      ctx={ctx}
      current="/live"
      title="ZOBIUM LIVE"
      subtitle="Le jeu en direct : ouvertures de serveurs, mises à jour et actualités. Chaque information cite sa source et sa date."
    >
      <LiveCenter csrfToken={ctx.csrfToken} canWiki={ctx.permissions.has('wiki.view')} />
    </AppShell>
  );
}
