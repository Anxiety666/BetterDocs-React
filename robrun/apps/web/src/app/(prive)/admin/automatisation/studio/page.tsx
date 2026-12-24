import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { SmartStudio } from '@/components/smart-studio';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Atelier SMART' };

export default async function SmartStudioPage() {
  const ctx = await requireRoute('/admin/automatisation/studio');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/automatisation/studio"
      title="Atelier SMART"
      pageIcon="emb-automation"
      subtitle="Supervisez vos automatisations, réglez leurs conditions et composez leurs messages Discord avec un aperçu immédiat."
    >
      <AdminGuide
        purpose="Contrôler chaque automatisation (quand, si, alors), simuler avant d’activer et personnaliser le message sans toucher au bot."
        effect="Les conditions et l’atelier modifient seulement ce que le bot publie ; rien n’est envoyé depuis cette page, les aperçus utilisent des valeurs fictives."
        safety="Aucune action sur l’argent, les rôles ou les sanctions ; l’import n’active jamais et ne choisit aucun salon ; trop d’échecs d’affilée arrêtent l’automatisation."
      />
      <SmartStudio csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
