import { AppShell } from '@/components/app-shell';
import { FinanceGuide } from '@/components/finance-guide';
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
      subtitle="Qui rapporte le plus au clan par rapport à ce qu’il coûte. Choisissez une période pour comparer."
      variant="compact"
    >
      <div className="space-y-6">
        <LeaderboardView
          csrfToken={ctx.csrfToken}
          canOpenMembers={ctx.permissions.has('members.view')}
          meId={ctx.user.id}
          meUsername={ctx.user.username}
        />
        <FinanceGuide current="ranking" compact />
      </div>
    </AppShell>
  );
}
