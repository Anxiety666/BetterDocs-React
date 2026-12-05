import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icons';
import { RoleChip } from '@/components/role-chip';
import { formatDate } from '@/lib/format';
import { visibleRoutes } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { getUserRoles } from '@/server/services/user';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tableau de bord' };

export default async function DashboardPage() {
  const ctx = await requireRoute('/tableau-de-bord');
  const roles = await getUserRoles(getDeps().prisma, ctx.roleIds);
  const name = ctx.user.globalName ?? ctx.user.username;
  const links = visibleRoutes(ctx.permissions).filter((r) => r.href !== '/tableau-de-bord');

  return (
    <AppShell
      ctx={ctx}
      current="/tableau-de-bord"
      title="Tableau de bord"
      subtitle={`Bienvenue, ${name}. Voici un aperçu de votre accès à l'espace privé.`}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-6 lg:col-span-2">
          <div className="flex items-center gap-4">
            <Avatar discordId={ctx.user.discordId} hash={ctx.user.avatar} size={64} />
            <div className="min-w-0">
              <p className="truncate text-xl font-bold">{name}</p>
              <p className="truncate text-sm text-dim">@{ctx.user.username}</p>
              <p className="mt-1 font-mono text-xs text-dim">ID {ctx.user.discordId}</p>
            </div>
          </div>
          <h2 className="eyebrow mt-8">Vos rôles Discord</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {roles.length ? (
              roles.map((r) => <RoleChip key={r.id} name={r.name} color={r.color} />)
            ) : (
              <p className="text-sm text-dim">Aucun rôle connu.</p>
            )}
          </div>
        </section>

        <section className="card p-6">
          <h2 className="eyebrow">Session</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div>
              <dt className="text-dim">Permissions actives</dt>
              <dd className="text-2xl font-black">{ctx.permissions.size}</dd>
            </div>
            <div>
              <dt className="text-dim">Session valide jusqu&apos;au</dt>
              <dd className="font-medium">{formatDate(ctx.sessionExpiresAt)}</dd>
            </div>
            <div>
              <dt className="text-dim">Rôles vérifiés auprès de Discord</dt>
              <dd className="font-medium">{formatDate(ctx.user.rolesVerifiedAt)}</dd>
            </div>
          </dl>
        </section>

        <section className="card p-6 lg:col-span-3">
          <h2 className="eyebrow">Vos accès</h2>
          {links.length ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {links.map((r) => (
                <li key={r.href}>
                  <Link
                    href={r.href}
                    className="flex h-full items-start gap-3 rounded-lg border border-line bg-panel-2 p-4 transition-colors hover:border-crimson/50"
                  >
                    <Icon name={r.icon} className="mt-0.5 size-5 shrink-0 text-crimson" />
                    <span>
                      <span className="block font-semibold">{r.label}</span>
                      <span className="text-sm text-dim">{r.description}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-dim">Aucun autre module n&apos;est accessible avec vos rôles actuels.</p>
          )}
          <p className="mt-6 border-t border-line pt-4 text-sm text-dim">
            Les modules de jeu ROB RUN seront ajoutés au fil des prochaines phases du projet. Cette première version pose les fondations :
            connexion Discord, rôles et permissions.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
