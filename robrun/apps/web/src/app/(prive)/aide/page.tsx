import { COMMANDS } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { HelpCenter, type HelpItem } from '@/components/help-center';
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
  const routes = visibleRoutes(ctx.permissions).filter((r) => r.href !== '/aide');
  const has = (href: string) => routes.some((r) => r.href === href);
  const items: HelpItem[] = [];
  for (const r of routes)
    items.push({
      key: `page-${r.href}`,
      category: 'Pages du site',
      title: r.navLabel ?? r.label,
      text: r.description,
      href: r.href,
      hrefLabel: `Ouvrir « ${r.navLabel ?? r.label} »`,
    });
  const usable = COMMANDS.filter((c) => c.required.every((p) => ctx.permissions.has(p)));
  for (const c of usable)
    items.push({
      key: `cmd-${c.name}`,
      category: 'Commandes Discord',
      title: `/${c.name}`,
      text: `${c.description}.${c.writes ? ' Cette commande écrit : une confirmation est toujours demandée.' : ' La réponse est privée.'}`,
      example: c.usage.replace(/`/g, '').split(' — ')[0],
    });
  const hidden = COMMANDS.length - usable.length;
  if (hidden > 0)
    items.push({
      key: 'cmd-hidden',
      category: 'Commandes Discord',
      title: `${hidden} autres commandes existent`,
      text: 'Elles sont réservées à d’autres rôles : vos rôles actuels ne leur donnent pas accès. Tapez /aide sur Discord pour voir la liste exacte qui vous est ouverte.',
    });
  items.push(
    {
      key: 'ops-1',
      category: 'Opérations',
      title: 'Répondre à une opération',
      text: 'Ouvrez « Opérations », choisissez Présent, Incertain ou Absent. Vous pouvez changer d’avis jusqu’au début. Sur Discord, les mêmes boutons sont sous le message de l’opération et un rappel est envoyé avant le départ.',
      ...(has('/operations') ? { href: '/operations', hrefLabel: 'Voir les opérations' } : {}),
    },
    {
      key: 'ops-2',
      category: 'Opérations',
      title: 'Que se passe-t-il si une opération change ?',
      text: 'Si la date, l’heure ou le nombre de places change, ou si l’opération est annulée, les personnes concernées sont prévenues sur Discord.',
    },
    {
      key: 'argent-1',
      category: 'Clan et argent',
      title: 'D’où viennent les chiffres de finances ?',
      text: 'Ils viennent uniquement de ce qui est enregistré sur le site : argent rapporté, argent dépensé, bénéfice net et ratio de rentabilité. Ce n’est pas le solde réel du jeu, et le site ne communique pas avec le jeu.',
      ...(has('/finances') ? { href: '/finances', hrefLabel: 'Ouvrir les finances' } : {}),
    },
    {
      key: 'savoir-1',
      category: 'Explorer le jeu',
      title: 'Trouver une information sur le jeu',
      text: 'L’encyclopédie regroupe armes, clés, braquages, guides et astuces, chacune avec sa source et son niveau de fiabilité. ZOBIUM STRATEGY compare et planifie ; ZOBIUM INTELLIGENCE répond en citant ses sources.',
      ...(has('/encyclopedie') ? { href: '/encyclopedie', hrefLabel: 'Ouvrir l’encyclopédie' } : {}),
    },
    {
      key: 'savoir-2',
      category: 'Explorer le jeu',
      title: 'Apprendre pas à pas',
      text: 'L’Académie propose des parcours courts avec quiz corrigés. Suivre sa progression est facultatif et ne donne aucun rôle Discord.',
      ...(has('/academie') ? { href: '/academie', hrefLabel: 'Ouvrir l’Académie' } : {}),
    },
  );
  for (const [t, d] of GLOSSARY) items.push({ key: `g-${t}`, category: 'Glossaire', title: t, text: d });
  for (const [q, a] of FAQ) items.push({ key: `f-${q}`, category: 'Questions fréquentes', title: q, text: a });
  const categories = [...new Set(items.map((i) => i.category))];
  const steps = [
    { title: 'Découvrir le site', text: 'Un tour en quelques étapes des pages ouvertes à vos rôles.', href: '/tableau-de-bord' },
    ...(has('/encyclopedie')
      ? [{ title: 'Explorer les connaissances', text: 'Armes, clés, braquages, guides.', href: '/encyclopedie' }]
      : []),
    ...(has('/academie') ? [{ title: 'Suivre un parcours', text: 'Un premier module de quelques minutes.', href: '/academie' }] : []),
    ...(has('/operations') ? [{ title: 'Répondre à une opération', text: 'Présent, incertain ou absent.', href: '/operations' }] : []),
  ].slice(0, 4);
  return (
    <AppShell
      ctx={ctx}
      current="/aide"
      title="Centre d’aide"
      subtitle="Cherchez un sujet, ou suivez les premiers pas : tout est expliqué sans avoir besoin du staff."
    >
      <HelpCenter items={items} categories={categories} steps={steps} />
    </AppShell>
  );
}
