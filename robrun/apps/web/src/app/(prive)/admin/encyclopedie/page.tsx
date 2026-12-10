import { AppShell } from '@/components/app-shell';
import { AssistantAdmin } from '@/components/wiki/assistant-admin';
import { AssistantFeedbackAdmin } from '@/components/wiki/assistant-feedback-admin';
import { WikiAdmin } from '@/components/wiki/wiki-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestion de l’encyclopédie' };

export default async function WikiAdminPage() {
  const ctx = await requireRoute('/admin/encyclopedie');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/encyclopedie"
      title="Gestion de l’encyclopédie"
      subtitle="Les brouillons ne sont visibles que des rédacteurs ; publier, archiver, modifier une fiche publiée et importer exigent « Administrer l’encyclopédie »."
    >
      <WikiAdmin csrfToken={ctx.csrfToken} />
      <AssistantAdmin csrfToken={ctx.csrfToken} />
      <AssistantFeedbackAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
