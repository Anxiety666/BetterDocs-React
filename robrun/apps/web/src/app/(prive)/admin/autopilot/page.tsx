import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { AutopilotCenter } from '@/components/autopilot/autopilot-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'SMART AUTOPILOT' };

export default async function AutopilotPage() {
  const ctx = await requireRoute('/admin/autopilot');
  const has = (k: string) => (ctx.permissions as ReadonlySet<string>).has(k);
  return (
    <AppShell
      ctx={ctx}
      current="/admin/autopilot"
      title="SMART AUTOPILOT"
      pageIcon="emb-autopilot"
      subtitle="Analyse de votre serveur Discord, plan d’installation personnalisé, création des salons manquants et configuration de toutes les automatisations."
    >
      <AdminGuide
        purpose="Configurer le bot en quelques clics : le site analyse votre serveur, propose un plan (salons réutilisés ou créés, automatisations associées, horaires, mentions) puis l’applique après votre validation."
        effect="Les salons manquants sont créés et les automatisations enregistrées avec les réglages recommandés ; une sauvegarde de la configuration précédente est conservée et restaurable."
        safety="Aucun salon n’est jamais supprimé ni modifié, aucun droit Administrateur n’est accordé, aucune mention collective n’est activée, les salons réservés restent invisibles pour tous, et une seconde installation ne crée aucun doublon."
      />
      <AutopilotCenter
        csrf={ctx.csrfToken}
        canManage={has('automation.manage') && has('discord.channels.manage')}
        canAdvanced={has('automation.advanced')}
      />
    </AppShell>
  );
}
