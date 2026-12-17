import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { AssistantAdmin } from '@/components/wiki/assistant-admin';
import { LlmAdmin } from '@/components/wiki/llm-admin';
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
      <AdminGuide
        purpose="Relire, corriger et publier les fiches de connaissances du jeu ; suivre les signalements."
        effect="Une fiche publiée est visible par tous les lecteurs de l’encyclopédie et utilisée par l’assistant ; un brouillon reste privé."
        safety="Une correction manuelle est protégée contre les imports automatiques ; chaque modification garde son historique."
        actions={[{ label: 'Voir l’encyclopédie', href: '/encyclopedie' }]}
      />
      <WikiAdmin csrfToken={ctx.csrfToken} />
      <AssistantAdmin csrfToken={ctx.csrfToken} />
      <LlmAdmin csrfToken={ctx.csrfToken} canManage={ctx.permissions.has('wiki.manage') && ctx.permissions.has('settings.manage')} />
      <AssistantFeedbackAdmin csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
