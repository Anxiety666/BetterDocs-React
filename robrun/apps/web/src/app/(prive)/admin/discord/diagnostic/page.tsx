import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import Link from 'next/link';
import { DiscordDiagnostic } from '@/components/discord-diagnostic';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Diagnostic du centre Discord' };

export default async function DiscordDiagnosticPage() {
  const ctx = await requireRoute('/admin/discord/diagnostic');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/discord/diagnostic"
      title="Diagnostic du centre Discord"
      subtitle="Comprenez en quelques secondes pourquoi un envoi depuis le site réussit ou échoue, sans publier le moindre message."
    >
      <AdminGuide
        purpose="Vérifier la chaîne complète : jeton du bot, serveur configuré, droits du bot et les vôtres, intents, liaison avec le bot, automatisations, base de données."
        effect="Uniquement des lectures : aucun message n’est envoyé, rien n’est modifié sur Discord ni dans la base."
        safety="Aucun jeton ni secret n’est affiché. Réservé aux administrateurs disposant de « Réglages du centre Discord »."
      />
      <p className="mb-3 text-sm">
        <Link href="/admin/discord" className="btn">
          Retour au DISCORD CONTROL CENTER
        </Link>
      </p>
      <DiscordDiagnostic csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
