import { listVisibleAnnouncements } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AnnouncementCard } from '@/components/announcement-card';
import { Empty, Unavailable } from '@/components/ui/states';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Annonces' };

export default async function AnnouncementsPage() {
  const ctx = await requireRoute('/annonces');
  const deps = getDeps();
  let list: Awaited<ReturnType<typeof listVisibleAnnouncements>> | null = null;
  try {
    list = await listVisibleAnnouncements(deps.prisma, { roleIds: ctx.roleIds, now: deps.now(), limit: 50 });
  } catch (error) {
    deps.logger.warn('Annonces illisibles', { error });
  }
  return (
    <AppShell ctx={ctx} current="/annonces" title="Annonces" subtitle="Annonces internes du site. Elles ne sont pas publiées sur Discord.">
      {list === null ? (
        <Unavailable what="Annonces" />
      ) : list.length === 0 ? (
        <Empty>Aucune annonce en cours pour vos rôles.</Empty>
      ) : (
        <ul className="space-y-4">
          {list.map((a) => (
            <li key={a.id}>
              <AnnouncementCard a={a} />
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
