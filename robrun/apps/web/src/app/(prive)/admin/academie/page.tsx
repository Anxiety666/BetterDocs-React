import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { AcademyAdmin } from '@/components/academy/academy-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion de l’académie' };

export default async function AcademyAdminPage() {
  const ctx = await requireRoute('/admin/academie');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/academie"
      title="Gestion de l’académie"
      subtitle="Les brouillons ne sont visibles que du staff ; publier ou corriger un module publié exige « Administrer l’encyclopédie »."
    >
      <AdminGuide
        purpose="Écrire, relire et publier les modules pédagogiques de l’Académie."
        effect="Un module publié devient lisible par tous les membres ayant accès à l’Académie ; un brouillon reste visible du staff seulement."
        safety="Aucun rôle Discord n’est jamais attribué par l’Académie ; publier ou corriger un module publié exige un droit d’administration de l’encyclopédie."
        actions={[{ label: 'Voir l’Académie côté membre', href: '/academie' }]}
      />
      <AcademyAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
