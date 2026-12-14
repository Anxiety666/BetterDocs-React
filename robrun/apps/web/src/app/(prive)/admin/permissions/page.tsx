import { PERMISSION_DEFINITIONS, RECOMMENDED_PACKS, groupPermissionsByKind } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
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

  const packs = RECOMMENDED_PACKS.map((pk) => ({
    id: pk.id,
    label: pk.label,
    summary: pk.summary,
    consequences: [...pk.consequences],
    permissions: pk.permissions.map((perm) => ({ id: perm, label: PERMISSION_DEFINITIONS.find((d) => d.key === perm)?.label ?? perm })),
  }));

  return (
    <AppShell
      ctx={ctx}
      current="/admin/permissions"
      title="Permissions"
      subtitle="Associez des permissions du site aux rôles Discord. Discord reste la source de vérité des rôles détenus par chaque membre."
    >
      <AdminGuide
        purpose="Décider quelles permissions du site reçoit chaque rôle Discord."
        effect="Un changement s’applique à tous les membres qui détiennent le rôle, dès leur prochaine action."
        safety="Vous ne pouvez accorder que ce que vous détenez, ni modifier un rôle égal ou supérieur au vôtre ; les packs recommandés ne contiennent jamais de permission sensible."
      />
      <PermissionsWorkspace packs={packs} initialRoles={roles} groups={groups} delegable={[...ctx.permissions]} csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
