import { AppShell } from '@/components/app-shell';
import { LeaderboardView } from '@/components/leaderboard-view';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Classement de rentabilité' };

export default async function LeaderboardPage() {
  const ctx = await requireRoute('/classement');
  return (
    <AppShell
      ctx={ctx}
      current="/classement"
      title="Classement de rentabilité"
      subtitle="Argent rapporté et dépensé par joueur : rentabilité, bénéfice net, contributions. Aujourd’hui, semaine, mois, depuis toujours ou période libre."
    >
      <LeaderboardView csrfToken={ctx.csrfToken} canOpenMembers={ctx.permissions.has('members.view')} />
    </AppShell>
  );
}
