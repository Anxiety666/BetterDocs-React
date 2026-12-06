import { AppShell } from '@/components/app-shell';
import { LeaderboardView } from '@/components/leaderboard-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Classement des dons' };

export default async function LeaderboardPage() {
  const ctx = await requireRoute('/classement');
  return (
    <AppShell
      ctx={ctx}
      current="/classement"
      title="Classement des dons"
      subtitle="Contributions en monnaie virtuelle du jeu : général, hebdomadaire, mensuel ou sur une période libre."
    >
      <LeaderboardView csrfToken={ctx.csrfToken} canOpenMembers={ctx.permissions.has('members.view')} />
    </AppShell>
  );
}
