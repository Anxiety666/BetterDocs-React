'use client';

import { useRouter } from 'next/navigation';
import { FinanceRolesAdmin } from './finance-roles-admin';
import { PermissionsAdmin } from './permissions-admin';
import { RecommendedPacks, type PackView } from './recommended-packs';
import { TemplatesAdmin } from './templates-admin';
import { TreasuryRolesAdmin } from './treasury-roles-admin';

type AdminProps = Parameters<typeof PermissionsAdmin>[0];

/** Permissions par rôle + modèles. Après l'application d'un modèle, les données serveur sont rechargées et la liste des rôles repart de l'état réel. */
export function PermissionsWorkspace(props: AdminProps & { packs: PackView[] }) {
  const router = useRouter();
  const key = props.initialRoles.map((r) => `${r.id}:${r.permissions.join(',')}`).join('|');
  return (
    <div className="space-y-10">
      <PermissionsAdmin key={key} {...props} />
      <RecommendedPacks
        packs={props.packs}
        roles={props.initialRoles.map((r) => ({ id: r.id, name: r.name, editable: r.editable, permissions: r.permissions }))}
        csrfToken={props.csrfToken}
        onApplied={() => router.refresh()}
      />
      <FinanceRolesAdmin csrfToken={props.csrfToken} groups={props.groups} onApplied={() => router.refresh()} />
      <TreasuryRolesAdmin csrfToken={props.csrfToken} groups={props.groups} onApplied={() => router.refresh()} />
      <TemplatesAdmin
        csrfToken={props.csrfToken}
        groups={props.groups}
        roles={props.initialRoles.map((r) => ({ id: r.id, name: r.name, editable: r.editable, position: r.position }))}
        onApplied={() => router.refresh()}
      />
    </div>
  );
}
