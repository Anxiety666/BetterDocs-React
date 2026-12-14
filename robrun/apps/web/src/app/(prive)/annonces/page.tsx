import Link from 'next/link';
import { listVisibleAnnouncements, type AnnouncementDto } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AnnouncementCard } from '@/components/announcement-card';
import { Empty, Unavailable } from '@/components/ui/states';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Annonces' };

const DAY = 86_400_000;

/** Fil d'informations du clan : à la une (épinglées et importantes), récentes (14 jours), puis plus anciennes repliées. */
export default async function AnnouncementsPage() {
  const ctx = await requireRoute('/annonces');
  const deps = getDeps();
  let list: AnnouncementDto[] | null = null;
  try {
    list = await listVisibleAnnouncements(deps.prisma, { roleIds: ctx.roleIds, now: deps.now(), limit: 50 });
  } catch (error) {
    deps.logger.warn('Annonces illisibles', { error });
  }
  const now = deps.now().getTime();
  const featured = (list ?? []).filter((a) => a.pinned || a.importance !== 'INFO');
  const rest = (list ?? []).filter((a) => !(a.pinned || a.importance !== 'INFO'));
  const recent = rest.filter((a) => now - new Date(a.publishAt).getTime() <= 14 * DAY);
  const older = rest.filter((a) => now - new Date(a.publishAt).getTime() > 14 * DAY);
  const canManage = ctx.permissions.has('announcements.create');
  return (
    <AppShell
      ctx={ctx}
      current="/annonces"
      title="Annonces"
      subtitle="Le fil d’informations du clan. Ces annonces sont internes au site ; une annonce peut aussi être publiée sur Discord par ses auteurs."
    >
      {list === null ? (
        <Unavailable what="Annonces" />
      ) : list.length === 0 ? (
        <Empty>Aucune annonce en cours pour vos rôles. Les nouveautés du jeu sont sur ZOBIUM LIVE.</Empty>
      ) : (
        <div className="space-y-8">
          {featured.length > 0 && (
            <section aria-labelledby="an-top" className="space-y-3">
              <h2 id="an-top" className="sec-title">
                À la une
              </h2>
              <ul className="space-y-4">
                {featured.map((a) => (
                  <li key={a.id}>
                    <AnnouncementCard a={a} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {recent.length > 0 && (
            <section aria-labelledby="an-recent" className="space-y-3">
              <h2 id="an-recent" className="sec-title">
                Récentes <span className="text-sm font-normal text-muted">· 14 derniers jours</span>
              </h2>
              <ul className="space-y-3">
                {recent.map((a) => (
                  <li key={a.id}>
                    <AnnouncementCard a={a} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {older.length > 0 && (
            <details className="space-y-3">
              <summary className="min-h-11 cursor-pointer select-none text-sm font-medium">Plus anciennes ({older.length})</summary>
              <ul className="mt-3 space-y-3">
                {older.map((a) => (
                  <li key={a.id}>
                    <AnnouncementCard a={a} />
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="flex flex-wrap gap-2 text-sm">
            <Link href="/live" className="chip chip-u !min-h-11 lg:!min-h-9">
              Nouveautés du jeu : ZOBIUM LIVE
            </Link>
            <Link href="/operations" className="chip !min-h-11 hover:text-fg lg:!min-h-9">
              Prochaines opérations
            </Link>
            {canManage && (
              <Link href="/admin/annonces" className="chip !min-h-11 hover:text-fg lg:!min-h-9">
                Gérer les annonces
              </Link>
            )}
          </p>
        </div>
      )}
    </AppShell>
  );
}
