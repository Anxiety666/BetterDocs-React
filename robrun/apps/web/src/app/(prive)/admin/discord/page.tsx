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
      subtitle="Lisez les salons du serveur à la demande et publiez sous l’identité d’El Zobbot ; chaque action est attribuée à l’administrateur qui l’a faite."
    >
      <AdminGuide
        purpose="Consulter les conversations des salons que vous avez le droit de voir sur Discord, et publier, répondre, modifier ou supprimer des messages d’El Zobbot."
        effect="Les messages apparaissent sur Discord sous le nom du bot. La lecture n’enregistre rien : les conversations ne sont jamais copiées dans la base du site."
        safety="Aucun message privé, aucun salon que vous ne pouvez pas voir sur Discord, aucune mention collective sans confirmation ; chaque envoi est journalisé avec votre nom."
      />
      <p className="mb-3 text-sm">
        <Link href="/admin/serveur" className="btn">
          DISCORD SERVER MANAGER : rôles, salons, tickets, accueil, sauvegardes
        </Link>
      </p>
      <DiscordCenter csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
