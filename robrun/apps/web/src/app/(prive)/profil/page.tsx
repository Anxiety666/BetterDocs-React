import { AppShell } from '@/components/app-shell';
import { Avatar } from '@/components/avatar';
import { RoleChip } from '@/components/role-chip';
import { formatDate } from '@/lib/format';
import { getPermissionDefinition } from '@robrun/core';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';
import { getUserRoles } from '@/server/services/user';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mon profil' };

export default async function ProfilePage() {
  const ctx = await requireRoute('/profil');
  const roles = await getUserRoles(getDeps().prisma, ctx.roleIds);
  const name = ctx.user.globalName ?? ctx.user.username;
  const perms = [...ctx.permissions].sort();

  return (
    <AppShell
      ctx={ctx}
      current="/profil"
      title="Mon profil"
      subtitle="Informations issues de votre compte Discord. Elles sont synchronisées automatiquement."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card flex flex-col items-center p-8 text-center">
          <Avatar discordId={ctx.user.discordId} hash={ctx.user.avatar} size={112} />
          <p className="mt-4 text-xl font-bold">{name}</p>
          <p className="text-sm text-dim">@{ctx.user.username}</p>
          {ctx.isOwner && (
            <span className="mt-3 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-gold">
              Administrateur principal
            </span>
          )}
        </section>

        <section className="card p-6 lg:col-span-2">
          <h2 className="eyebrow">Compte</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-dim">Identifiant Discord</dt>
              <dd className="font-mono">{ctx.user.discordId}</dd>
            </div>
            <div>
              <dt className="text-dim">Première connexion</dt>
              <dd>{formatDate(ctx.user.firstLoginAt)}</dd>
            </div>
            <div>
              <dt className="text-dim">Dernière connexion</dt>
              <dd>{formatDate(ctx.user.lastLoginAt)}</dd>
            </div>
            <div>
              <dt className="text-dim">Rôles vérifiés le</dt>
              <dd>{formatDate(ctx.user.rolesVerifiedAt)}</dd>
            </div>
          </dl>
          <h2 className="eyebrow mt-8">Rôles</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {roles.length ? (
              roles.map((r) => <RoleChip key={r.id} name={r.name} color={r.color} />)
            ) : (
              <p className="text-sm text-dim">Aucun rôle connu.</p>
            )}
          </div>
        </section>

        <section className="card p-6 lg:col-span-3">
          <h2 className="eyebrow">Permissions effectives</h2>
          <p className="mt-2 text-sm text-dim">Cumul des permissions associées à vos rôles. Tout ce qui n&apos;est pas listé est refusé.</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {perms.map((p) => (
              <li key={p} className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                <p className="text-sm font-medium">{getPermissionDefinition(p)?.label ?? p}</p>
                <p className="font-mono text-xs text-dim">{p}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
