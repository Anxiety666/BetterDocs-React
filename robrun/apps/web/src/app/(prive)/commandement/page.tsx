import { commandOverview } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { CommandApp } from '@/components/command/command-app';
import type { Overview } from '@/components/command/command-shared';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'COMMAND CENTER' };

export default async function CommandPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const ctx = await requireRoute('/commandement');
  const { vue } = await searchParams;
  const deps = getDeps();
  const overview = await commandOverview(
    deps.prisma,
    { discordId: ctx.user.discordId, userId: ctx.user.id, roleIds: ctx.roleIds, permissions: ctx.permissions },
    deps.now(),
  );
  return (
    <AppShell
      ctx={ctx}
      current="/commandement"
      title="COMMAND CENTER"
      subtitle="Opérations, équipes, disponibilités et préparation du prochain Wipe."
    >
      <CommandApp
        initial={JSON.parse(JSON.stringify(overview)) as Overview}
        csrfToken={ctx.csrfToken}
        initialTab={vue}
        canManage={ctx.permissions.has('events.update')}
        canRespond={ctx.permissions.has('events.respond')}
        canCreate={ctx.permissions.has('events.create')}
      />
    </AppShell>
  );
}
