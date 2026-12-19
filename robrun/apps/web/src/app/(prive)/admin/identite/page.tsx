import { AppShell } from '@/components/app-shell';
import { IdentityAdmin } from '@/components/identity/identity-admin';
import { AdminGuide } from '@/components/ui/admin-guide';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion de l’identité' };

export default async function IdentityAdminPage() {
  const ctx = await requireRoute('/admin/identite');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/identite"
      title="Gestion de l’identité"
      subtitle="Cadres, bannières, couleurs et titres. La lecture demande « Voir la configuration », tout retrait « Gérer la configuration »."
    >
      <AdminGuide
        purpose="Voir le catalogue des cosmétiques, leurs conditions de déblocage réelles, l’usage anonymisé et les éléments à corriger."
        effect="Retirer un cosmétique le rend non équipable ; les membres qui le portaient retrouvent l’élément par défaut. Rien n’est supprimé et la collection reste visible."
        safety="Un cosmétique ne donne jamais de permission, de rôle Discord ni d’expérience. Chaque retrait est journalisé sans donnée de membre ; les éléments par défaut ne peuvent pas être retirés."
        actions={[{ label: 'Ouvrir l’atelier', href: '/profil/atelier' }]}
      />
      <IdentityAdmin csrfToken={ctx.csrfToken} canManage={ctx.permissions.has('settings.manage')} />
    </AppShell>
  );
}
