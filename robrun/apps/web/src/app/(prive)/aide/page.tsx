import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { FinanceGuide } from '@/components/finance-guide';
import { Icon } from '@/components/icons';
import { GuideButton } from '@/components/welcome-guide';
import { visibleRoutes } from '@/lib/routes';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Aide et guide' };

const GLOSSARY: [string, string][] = [
  ['Rôle', 'Un grade Discord (Recrue, Équipier, Capitaine…). Vos rôles décident de ce que vous voyez et pouvez faire sur le site.'],
  [
    'Permission',
    'Un droit précis (voir la banque, créer une opération…). Les responsables les associent aux rôles. Les permissions « sensibles » touchent aux données des autres membres ou aux réglages : elles sont vérifiées à chaque action.',
  ],
  ['Opération', 'Un rendez-vous du clan avec une date, un objectif et parfois un nombre de places.'],
  [
    'Ratio de rentabilité',
    'Argent rapporté divisé par argent dépensé pour le joueur. Au-dessus de 1, le joueur rapporte plus qu’il ne coûte.',
  ],
  ['Bénéfice net', 'Argent rapporté moins argent dépensé.'],
  [
    'Période',
    'L’intervalle de dates affiché : aujourd’hui, cette semaine, ce mois-ci, depuis toujours ou des dates choisies. Elle change les chiffres, pas les règles de calcul.',
  ],
  ['Rapprochement', 'Une vérification : on compare le solde calculé par le site à celui constaté en jeu, et on note l’écart éventuel.'],
  ['Argent virtuel', 'Tous les montants sont l’argent du jeu ROB RUN. Le site ne gère aucun argent réel et ne communique pas avec le jeu.'],
];

const FAQ: [string, string][] = [
  [
    'Je ne vois pas une page dont on m’a parlé.',
    'Chaque page est réservée à certains rôles. Si elle manque à votre menu, vos rôles actuels n’y donnent pas accès. Demandez au staff si c’est une erreur ; rien n’est caché par oubli.',
  ],
  [
    'J’ai changé de rôle sur Discord mais le menu n’a pas bougé.',
    'Les droits sont relus en continu. Rechargez la page ; si rien ne change après une minute, déconnectez-vous puis reconnectez-vous.',
  ],
  [
    'Les heures sont-elles dans mon fuseau ?',
    'Sur le site, les opérations sont toujours à l’heure de Paris (heure d’été et d’hiver gérées). Sur Discord, l’heure s’affiche dans votre fuseau.',
  ],
  [
    'Je peux changer ma réponse à une opération ?',
    'Oui, jusqu’au début de l’opération. Si elle est complète, répondez « Incertain » ou revenez si quelqu’un se désiste.',
  ],
  [
    'Le solde de la banque ne correspond pas à mon jeu.',
    'Le solde du site est calculé à partir de ce qui y est saisi. Signalez l’écart à un responsable : il peut faire un rapprochement.',
  ],
  [
    'Qui voit mes données ?',
    'Voir la politique de confidentialité en bas de page. Vous pouvez demander l’accès ou l’effacement de vos données depuis votre profil.',
  ],
];

export default async function HelpPage() {
  const ctx = await requireRoute('/aide');
  const pages = visibleRoutes(ctx.permissions).filter((r) => r.href !== '/aide');
  const memberPages = pages.filter((r) => r.section === 'general');
  const adminPages = pages.filter((r) => r.section === 'admin');
  return (
    <AppShell ctx={ctx} current="/aide" title="Aide et guide" subtitle="Tout pour comprendre le site, sans avoir besoin du staff.">
      <div className="space-y-10">
        <section className="card flex flex-wrap items-center justify-between gap-4 p-5" aria-labelledby="h-guide">
          <div>
            <h2 id="h-guide" className="text-lg font-display font-medium">
              Guide de bienvenue
            </h2>
            <p className="mt-1 max-w-xl text-sm text-dim">
              Un tour en quelques étapes des pages qui vous sont ouvertes. Vous pouvez le relancer quand vous voulez.
            </p>
          </div>
          <GuideButton className="btn btn-primary">
            <Icon name="info" className="size-4" /> Lancer le guide
          </GuideButton>
        </section>

        <section aria-labelledby="h-pages" className="space-y-3">
          <h2 id="h-pages" className="text-lg font-display font-medium">
            À quoi sert chaque page
          </h2>
          <p className="text-sm text-dim">Seules les pages auxquelles vos rôles donnent accès sont listées.</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[...memberPages, ...adminPages].map((r) => (
              <li key={r.href}>
                <Link href={r.href} className="card flex h-full gap-3 p-4 transition-colors hover:border-line-strong">
                  <Icon name={r.icon} className="mt-0.5 size-[18px] shrink-0 text-signal" />
                  <span>
                    <span className="block text-sm font-medium">{r.navLabel ?? r.label}</span>
                    <span className="mt-0.5 block text-sm text-dim">{r.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="h-argent" className="space-y-3">
          <h2 id="h-argent" className="text-lg font-display font-medium">
            L’argent du clan, expliqué
          </h2>
          <FinanceGuide />
        </section>

        <section aria-labelledby="h-ops" className="space-y-3">
          <h2 id="h-ops" className="text-lg font-display font-medium">
            Les opérations
          </h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-dim">
            <li>Ouvrez la page « Opérations » : les rendez-vous à venir s’affichent avec un compte à rebours.</li>
            <li>Répondez « Présent », « Incertain » ou « Absent ». Vous pouvez changer d’avis jusqu’au début.</li>
            <li>Sur Discord, les mêmes boutons sont sous le message de l’opération, et un rappel est envoyé avant le départ.</li>
            <li>
              Si la date, l’heure ou le nombre de places change, ou si l’opération est annulée, les personnes concernées sont prévenues sur
              Discord.
            </li>
          </ol>
        </section>

        <section aria-labelledby="h-discord" className="space-y-3">
          <h2 id="h-discord" className="text-lg font-display font-medium">
            Sur Discord
          </h2>
          <p className="text-sm text-dim">
            Le bot El Zobbot répond en privé à des commandes comme{' '}
            <code className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-xs">/profil</code>,{' '}
            <code className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-xs">/classement</code> ou{' '}
            <code className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-xs">/banque</code>. Tapez{' '}
            <code className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-xs">/aide</code> pour voir celles qui vous sont ouvertes. Les
            commandes qui écrivent (saisir une contribution, une dépense) demandent toujours une confirmation.
          </p>
        </section>

        <section aria-labelledby="h-glossaire" className="space-y-3">
          <h2 id="h-glossaire" className="text-lg font-display font-medium">
            Glossaire
          </h2>
          <dl className="divide-y divide-line rounded-xl border border-line bg-panel">
            {GLOSSARY.map(([t, d]) => (
              <div key={t} className="grid gap-1 p-4 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="text-sm font-medium">{t}</dt>
                <dd className="text-sm text-dim">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="h-faq" className="space-y-3">
          <h2 id="h-faq" className="text-lg font-display font-medium">
            Questions fréquentes
          </h2>
          <div className="space-y-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className="card group p-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-medium [&::-webkit-details-marker]:hidden">
                  {q}
                </summary>
                <p className="mt-2 text-sm text-dim">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
