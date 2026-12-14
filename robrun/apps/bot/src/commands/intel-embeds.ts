import {
  SOURCE_LINKS,
  buildOverview,
  estimateWipe,
  formatCountdown,
  listServers,
  loadSteamNews,
  type CommandEnv,
  type IntelStatus,
  type SourceInfo,
} from '@robrun/core';
import { COLOR, plain, type Embed } from './embeds';
import { callout, headline, nextStep, problemBlock } from './design';

/**
 * Commandes de renseignements (phase 10) : LECTURE SEULE. Les données viennent du cache partagé avec le site (actualisé au besoin, avec quota) ;
 * chaque réponse cite sa source, la date d'actualisation et signale une donnée périmée ou indisponible. Aucune donnée de membre n'est utilisée.
 */
const FOOTER = 'Données publiques · MetaForge et Steam';
const REGIONS: Record<string, string> = { eu: 'Europe', na: 'Amérique du Nord' };
const TYPES: Record<string, string> = { 'first-timers': 'nouveaux joueurs', veterans: 'vétérans' };
const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
const paris = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const when = (d: Date | number) => paris.format(d);
const ago = (ms: number) =>
  ms < 3_600_000
    ? `${Math.max(1, Math.round(ms / 60_000))} min`
    : ms < 172_800_000
      ? `${Math.round(ms / 3_600_000)} h`
      : `${Math.round(ms / 86_400_000)} j`;
const label = (p: 'metaforge' | 'steam') => (p === 'metaforge' ? 'MetaForge' : 'Steam');

function sourceLine(s: SourceInfo): string {
  const state: Record<IntelStatus, string> = { fresh: '', stale: ' — donnée périmée', unavailable: ' — indisponible' };
  return `${label(s.provider)}${s.fetchedAt ? ` · actualisé le ${when(s.fetchedAt)}` : ''}${state[s.status]}`;
}
const base = (color: number, sources: SourceInfo[]): Embed => ({
  color,
  footer: { text: `${FOOTER} · ${sources.map(sourceLine).join(' · ')}`.slice(0, 2000) },
});

export async function serversEmbed(env: CommandEnv, filter: { region: string | null; type: string | null }): Promise<Embed> {
  const o = await buildOverview(env, { live: true });
  const regions = o.servers.regions.filter((r) => !filter.region || r.id === filter.region);
  const list = await listServers(env.prisma, {
    region: filter.region ?? undefined,
    type: filter.type ?? undefined,
    state: 'open',
    page: 1,
    pageSize: 8,
  });
  const fields: NonNullable<Embed['fields']> = [];
  if (regions.length)
    fields.push({
      name: 'Serveurs ouverts par région',
      value: regions
        .map(
          (r) =>
            `${REGIONS[r.id] ?? r.name} : **${fmt(r.count)}**${r.nextOpeningAt ? ` · prochaine ouverture planifiée ${when(r.nextOpeningAt)}` : ''}`,
        )
        .join('\n'),
    });
  if (list.rows.length)
    fields.push({
      name: 'Derniers serveurs ouverts',
      value: list.rows
        .map(
          (s) =>
            `• **${plain(s.name)}** — ${REGIONS[s.region] ?? s.region}, ${TYPES[s.type] ?? s.type}${s.startedAt ? `, il y a ${ago(env.now().getTime() - s.startedAt.getTime())}` : ''}`,
        )
        .join('\n'),
    });
  if (o.clan && !o.clan.sessionChanged)
    fields.push({ name: 'Serveur du clan', value: `${plain(o.clan.serverName)}${o.clan.closed ? ' — **fermé**' : ''}` });
  return {
    ...base(COLOR.info, [o.servers.source]),
    title: headline('server', 'Serveurs de jeu'),
    url: SOURCE_LINKS.metaforge,
    description:
      o.servers.source.status === 'unavailable'
        ? problemBlock({
            problem: 'Les données des serveurs sont indisponibles pour le moment.',
            cause: 'MetaForge ne répond pas.',
            fix: 'Réessayez dans quelques minutes. Les dernières données connues ne sont pas affichées pour éviter une information périmée.',
          })
        : fields.length === 0
          ? `${callout('help', 'Aucun serveur ouvert ne correspond à ce filtre.')}\n${nextStep('Relancez `/serveurs` sans filtre de région ou de type.')}`
          : undefined,
    fields,
  };
}

export async function wipeEmbed(env: CommandEnv): Promise<Embed> {
  const o = await buildOverview(env, { live: false });
  const clan = o.clan;
  if (!clan) {
    return {
      ...base(COLOR.neutral, [o.servers.source]),
      title: headline('wipe', 'Wipe estimé'),
      description: [
        callout('help', 'Aucun serveur n’est choisi comme serveur du clan : pas d’estimation possible.'),
        nextStep('Un administrateur le sélectionne dans la page **Renseignements** du site.'),
      ].join('\n'),
    };
  }
  const now = env.now();
  const nextOpening = o.servers.regions.find((r) => r.id === clan.region)?.nextOpeningAt ?? null;
  const fields: NonNullable<Embed['fields']> = [
    { name: 'Serveur du clan', value: `${plain(clan.serverName)} (${REGIONS[clan.region] ?? clan.region})`, inline: true },
    ...(clan.startedAt ? [{ name: 'Ouvert depuis', value: `${ago(now.getTime() - clan.startedAt.getTime())}`, inline: true }] : []),
  ];
  let description: string;
  if (clan.sessionChanged) {
    description = [
      callout('warning', 'Une nouvelle session de jeu est active.'),
      nextStep('Choisissez le nouveau serveur du clan dans **Renseignements**.'),
    ].join('\n');
  } else if (clan.closed) {
    description = [
      callout('error', 'Ce serveur est constaté **fermé**.'),
      'Aucune remise à zéro financière n’a été lancée : un Wipe se décide par les administrateurs principaux.',
    ].join('\n');
  } else {
    const est = await estimateWipe(env.prisma, clan.region, clan.startedAt);
    if (est) {
      const left = formatCountdown(est.likely.getTime() - now.getTime());
      fields.push({ name: 'Wipe ESTIMÉ', value: `vers le ${when(est.likely)}${left ? ` (${left})` : ' (déjà dépassé)'}`, inline: true });
      description = [
        callout('warning', '**Estimation**, pas une date annoncée par le jeu.'),
        `Basée sur ${est.basedOn} serveurs déjà fermés en ${REGIONS[clan.region] ?? clan.region} (durée médiane ${est.medianDays} j).`,
        `Fourchette : du ${when(est.earliest)} au ${when(est.latest)}.`,
      ].join('\n');
    } else description = 'Pas assez de serveurs fermés observés pour estimer la fin du serveur.';
  }
  if (nextOpening) fields.push({ name: 'Prochaine ouverture planifiée', value: `${when(nextOpening)} (selon MetaForge)` });
  return {
    ...base(clan.closed ? COLOR.danger : COLOR.warning, [o.servers.source]),
    title: headline('wipe', 'Wipe estimé'),
    description,
    fields,
  };
}

export async function playersEmbed(env: CommandEnv): Promise<Embed> {
  const o = await buildOverview(env, { live: true });
  const p = o.players;
  if (p.now === null)
    return {
      ...base(COLOR.neutral, [p.source]),
      title: headline('server', 'Joueurs connectés'),
      description: problemBlock({
        problem: 'Le nombre de joueurs est indisponible pour le moment.',
        cause: 'Steam ne répond pas.',
        fix: 'Réessayez dans quelques minutes.',
      }),
    };
  const fields: NonNullable<Embed['fields']> = [{ name: 'Connectés sur Steam', value: `**${fmt(p.now)}**`, inline: true }];
  if (p.change24h !== null)
    fields.push({ name: 'Sur 24 h', value: `${p.change24h > 0 ? '+' : ''}${p.change24h.toLocaleString('fr-FR')} %`, inline: true });
  if (p.peak24h !== null) fields.push({ name: 'Pic relevé sur 24 h', value: fmt(p.peak24h), inline: true });
  return {
    ...base(COLOR.success, [p.source]),
    title: headline('server', 'Joueurs connectés'),
    url: SOURCE_LINKS.steam,
    description: p.change24h === null ? 'La tendance apparaîtra quand assez de relevés auront été enregistrés.' : undefined,
    fields,
  };
}

/** Une URL https reste un lien Markdown valide : parenthèses, chevrons et espaces sont encodés. */
const linkSafe = (u: string): string => u.replace(/[()<>\s]/g, (c) => encodeURIComponent(c));

export async function newsEmbed(env: CommandEnv, count: number): Promise<Embed> {
  const res = await loadSteamNews(env);
  const source: SourceInfo = { provider: 'steam', status: res.status, fetchedAt: res.fetchedAt, error: res.error };
  if (!res.data?.length)
    return {
      ...base(COLOR.neutral, [source]),
      title: headline('server', 'Actualités du jeu'),
      description: `${callout('help', 'Aucune actualité disponible pour le moment.')}\n${nextStep('Réessayez plus tard : les nouvelles viennent de Steam.')}`,
    };
  return {
    ...base(COLOR.info, [source]),
    title: headline('server', 'Actualités du jeu'),
    fields: res.data.slice(0, count).map((n) => ({
      name: `${n.isUpdate ? 'Mise à jour · ' : ''}${plain(n.title)}`.slice(0, 256),
      value: `${when(n.at)}${n.summary ? `\n${plain(n.summary).slice(0, 220)}` : ''}${n.url ? `\n[Publication originale](${linkSafe(n.url)})` : ''}`,
    })),
  };
}
