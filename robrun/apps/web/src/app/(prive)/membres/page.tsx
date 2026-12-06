import { PERMISSION_DEFINITIONS } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { MembersView } from '@/components/members-view';
import { requireRoute } from '@/server/page-guard';

const CONTRIBUTION_READ = [
  'contributions.view',
  'contributions.history.view',
  'contributions.leaderboard.view',
  'contributions.create',
  'contributions.correct',
] as const;

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Membres' };

export default async function MembersPage() {
  const ctx = await requireRoute('/membres');
  const labels = Object.fromEntries(PERMISSION_DEFINITIONS.map((p) => [p.key, p.label]));
  return (
    <AppShell
      ctx={ctx}
      current="/membres"
      title="Membres"
      subtitle="Membres du serveur Discord, d'après la dernière synchronisation. « Jamais connecté » signifie : n'a jamais ouvert le site."
    >
      <MembersView
        csrfToken={ctx.csrfToken}
        permissionLabels={labels}
        canContributions={CONTRIBUTION_READ.some((p) => ctx.permissions.has(p))}
      />
    </AppShell>
  );
}
