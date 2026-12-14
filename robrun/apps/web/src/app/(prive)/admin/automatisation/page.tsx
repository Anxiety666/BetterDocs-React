import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { AutomationCenter } from '@/components/automation-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Centre d’automatisation' };

export default async function AutomationPage() {
  const ctx = await requireRoute('/admin/automatisation');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/automatisation"
      title="Centre d’automatisation"
      subtitle="Rapports, rappels et alertes publiés par le bot. Tout est désactivé par défaut ; rien n’agit sur l’argent, les rôles ou les sanctions."
    >
      <AdminGuide
        purpose="Choisir les messages que le bot publie seul (rapports, rappels, alertes) et dans quel salon."
        effect="Une automatisation activée publie sur Discord selon son programme ; le bouton « Tester » envoie des valeurs fictives, « Exécuter maintenant » envoie les vraies données."
        safety="Tout est désactivé par défaut ; aucune automatisation n’agit sur l’argent, les rôles ou les sanctions ; le contenu sensible dans un salon non réservé exige une autorisation explicite."
      />
      <AutomationCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
