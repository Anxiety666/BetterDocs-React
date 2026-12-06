import { groupPermissionsByKind } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { PermissionsWorkspace } from '@/components/permissions-workspace';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';
import { listRolesWithGrants } from '@/server/services/admin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Permissions' };

export default async function PermissionsPage() {
  const ctx = await requireRoute('/admin/permissions');
  const roles = await listRolesWithGrants(getDeps().prisma, { roleIds: ctx.roleIds, isOwner: ctx.isOwner });
  const groups = groupPermissionsByKind().map((g) => ({
    kind: g.kind,
    label: g.label,
    permissions: g.permissions.map((p) => ({ key: p.key, label: p.label, description: p.description, sensitive: p.sensitive })),
  }));

  return (
    <AppShell
      ctx={ctx}
      current="/admin/permissions"
      title="Permissions"
      subtitle="Associez des permissions du site aux rôles Discord. Discord reste la source de vérité des rôles détenus par chaque membre."
    >
      <PermissionsWorkspace initialRoles={roles} groups={groups} delegable={[...ctx.permissions]} csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
