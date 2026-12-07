import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { Icon } from '@/components/icons';
import { visibleRoutes, type RouteDef } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Administration' };

export default async function AdminHome() {
  const ctx = await requireRoute('/admin');
  const { prisma } = getDeps();
  const [roles, grants, members] = await Promise.all([
    prisma.discordRole.count({ where: { deletedAt: null } }),
    prisma.rolePermission.count(),
    prisma.user.count({ where: { inGuild: true } }),
  ]);
  const visible = visibleRoutes(ctx.permissions);
  // Centre d'administration : la liste des membres (hors section « admin ») y est regroupée avec les outils d'administration.
  const sections: RouteDef[] = [
    ...visible.filter((r) => r.href === '/membres'),
    ...visible.filter((r) => r.section === 'admin' && r.href !== '/admin'),
  ];

  return (
    <AppShell
      ctx={ctx}
      current="/admin"
      title="Centre d'administration"
      subtitle="Membres, permissions, annonces, journal d'audit, configuration et état du bot. Chaque action est contrôlée côté serveur et journalisée."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ['Rôles Discord synchronisés', roles],
          ['Permissions accordées', grants],
          ['Membres connus', members],
        ].map(([label, value]) => (
          <div key={label as string} className="card p-5">
            <p className="eyebrow">{label}</p>
            <p className="mt-2 text-4xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <h2 className="eyebrow mb-3 mt-10">Outils</h2>
      {sections.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {sections.map((r) => (
            <li key={r.href}>
              <Link href={r.href} className="card flex h-full items-start gap-4 p-5 transition-colors hover:border-crimson/50">
                <Icon name={r.icon} className="mt-1 size-6 text-signal" />
                <span>
                  <span className="block text-lg font-semibold">{r.label}</span>
                  <span className="text-sm text-dim">{r.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-dim">Votre rôle donne accès à l&apos;administration, mais à aucun outil pour le moment.</p>
      )}
    </AppShell>
  );
}
