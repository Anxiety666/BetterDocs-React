import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { AssetsAdmin } from '@/components/assets/assets-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ressources du jeu' };

export default async function AssetsAdminPage() {
  const ctx = await requireRoute('/admin/ressources');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/ressources"
      title="Ressources du jeu"
      subtitle="Catalogue central des objets du jeu et de leurs images : droits, associations et validation."
    >
      <AdminGuide
        purpose="Savoir quels objets du jeu ont une vraie image autorisée, lesquels n’en ont pas, et valider chaque image."
        effect="Une image n’apparaît sur le site, dans l’assistant et dans Discord qu’une fois validée avec une licence décrite."
        safety="Aucune image n’est téléchargée automatiquement ; sans autorisation de l’éditeur du jeu, les objets gardent un emplacement neutre."
        actions={[{ label: 'Voir l’encyclopédie', href: '/encyclopedie' }]}
      />
      <AssetsAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
