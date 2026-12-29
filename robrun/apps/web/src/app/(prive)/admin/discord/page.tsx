import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import Link from 'next/link';
import { DiscordCenter } from '@/components/discord-center';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'DISCORD CONTROL CENTER' };

export default async function DiscordCenterPage() {
  const ctx = await requireRoute('/admin/discord');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/discord"
      title="DISCORD CONTROL CENTER"
      hero={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-u="discord">
          <h1 className="font-display text-xl font-medium sm:text-2xl">DISCORD CONTROL CENTER</h1>
          <p className="min-w-0 flex-1 text-sm text-dim">
            Lisez les salons et publiez sous l’identité d’El Zobbot ; chaque action est journalisée à votre nom.
          </p>
          <Link href="/admin/serveur" className="btn !min-h-10 text-sm">
            Gérer le serveur (rôles, salons, tickets…)
          </Link>
        </div>
      }
    >
      <AdminGuide
        purpose="Consulter les conversations des salons que vous avez le droit de voir sur Discord, et publier, répondre, modifier ou supprimer des messages d’El Zobbot."
        effect="Les messages apparaissent sur Discord sous le nom du bot. La lecture n’enregistre rien : les conversations ne sont jamais copiées dans la base du site."
        safety="Aucun message privé, aucun salon que vous ne pouvez pas voir sur Discord, aucune mention collective sans confirmation ; chaque envoi est journalisé avec votre nom."
      />
      <DiscordCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
