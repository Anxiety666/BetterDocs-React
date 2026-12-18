import { AppShell } from '@/components/app-shell';
import { ProgressionAdmin } from '@/components/progression/progression-admin';
import { AdminGuide } from '@/components/ui/admin-guide';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion de la progression' };

export default async function ProgressionAdminPage() {
  const ctx = await requireRoute('/admin/progression');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/progression"
      title="Gestion de la progression"
      subtitle="Règles d’expérience, défis, objectifs collectifs, saisons et notifications. La lecture demande « Voir la configuration », toute modification « Gérer la configuration »."
    >
      <AdminGuide
        purpose="Activer et régler la progression des membres : expérience, niveaux, trophées, défis, objectifs et saisons."
        effect="Les règles ne s’appliquent qu’à partir de leur enregistrement : rien n’est recalculé rétroactivement. Les niveaux et titres sont honorifiques."
        safety="Un niveau ne donne jamais de permission ni de rôle Discord. Les objectifs financiers ne modifient jamais la banque. Chaque changement est journalisé ; une attribution manuelle exige un motif."
        actions={[{ label: 'Voir l’espace membre', href: '/progression' }]}
      />
      <ProgressionAdmin csrfToken={ctx.csrfToken} canManage={ctx.permissions.has('settings.manage')} />
    </AppShell>
  );
}
