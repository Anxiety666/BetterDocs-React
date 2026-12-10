import { AppShell } from '@/components/app-shell';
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
      <AcademyAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
