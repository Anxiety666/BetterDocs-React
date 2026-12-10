import { formatCountdown, formatParis } from '../events/time';
import { SOURCE_LINKS, TTL } from '../intel/constants';
import { peekIntel } from '../intel/cache';
import { buildOverview } from '../intel/overview';
import { estimateWipe, peekServerSummary, recentlyOpened } from '../intel/servers';
import { getClanServer, type NewsItem } from '../intel/service';
import { AUTOMATION_COLORS, buildEmbedMessage, safe } from './message';
import type { Builder, BuildEnv, BuildResult } from './reports';

/**
 * Constructeurs « renseignements sur le jeu » (phase 10) : LECTURE SEULE du cache partagé (le bot l'actualise), jamais d'appel réseau ici.
 * Chaque message cite sa source et la date d'actualisation ; une estimation est toujours dite estimation.
 */
const NOTHING: BuildResult = { kind: 'skip', code: 'nothing_to_report' };
const send = (
  body: Extract<BuildResult, { kind: 'send' }>['body'],
  summary: Record<string, string | number | boolean> = {},
  marks: string[] = [],
): BuildResult => ({ kind: 'send', body, marks, incidentIds: [], summary });
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const fmtInt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
const REGION_NAMES: Record<string, string> = { eu: 'Europe', na: 'Amérique du Nord' };
const TYPE_NAMES: Record<string, string> = { 'first-timers': 'nouveaux joueurs', veterans: 'vétérans' };
const regionName = (id: string) => REGION_NAMES[id] ?? id.toUpperCase();
const typeName = (id: string) => TYPE_NAMES[id] ?? id;
const source = (provider: 'metaforge' | 'steam', at: Date | null) =>
  `Source : ${provider === 'metaforge' ? 'MetaForge' : 'Steam'} (${SOURCE_LINKS[provider]})${at ? ` — actualisé le ${formatParis(at)}` : ''}`;
const ago = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : `${Math.round(ms / 3_600_000)} h`);

async function marked(env: BuildEnv, automationKey: string): Promise<Set<string>> {
  const rows = await env.db.automationItemMark.findMany({ where: { automationKey }, select: { itemKey: true } });
  return new Set(rows.map((m) => m.itemKey));
}

const serverOpened: Builder = async (env) => {
  const since = env.cfg.enabledSince ?? env.now;
  const type = typeof env.cfg.params.type === 'string' ? env.cfg.params.type : 'all';
  const rows = (await recentlyOpened(env.db, since, env.now, num(env.cfg.params.maxAgeHours, 6), 50)).filter(
    (r) => type === 'all' || r.type === type,
  );
  const done = await marked(env, 'game_server_opened');
  const fresh = rows.filter((r) => !done.has(`srvopen:${r.region}:${r.serverId}`)).slice(0, num(env.cfg.params.maxServers, 5));
  if (fresh.length === 0) return NOTHING;
  const lines = fresh.map(
    (r) =>
      `• **${safe(r.name, 40)}** — ${regionName(r.region)}, ${typeName(r.type)}${r.startedAt ? `, ouvert il y a ${ago(env.now.getTime() - r.startedAt.getTime())}` : ''}`,
  );
  return send(
    buildEmbedMessage({
      title: fresh.length > 1 ? `${fresh.length} nouveaux serveurs ouverts` : 'Nouveau serveur ouvert',
      color: AUTOMATION_COLORS.good,
      siteName: env.siteName,
      description: `${lines.join('\n')}\n\n${source('metaforge', env.now)}`,
    }),
    { servers: fresh.length },
    fresh.map((r) => `srvopen:${r.region}:${r.serverId}`),
  );
};

/** Âge maximal du relevé MetaForge pour annoncer une heure : au-delà, l'horaire a pu changer et on ne dit rien. */
const OPENING_MAX_AGE_MS = 5 * 60_000;
const OPENING_REGION_PARAMS: Record<string, string> = { eu: 'regionEu', na: 'regionNa' };

const openingSoon: Builder = async (env) => {
  const lead = Math.min(30, Math.max(1, num(env.cfg.params.leadMinutes, 5))) * 60_000;
  const res = await peekServerSummary({ prisma: env.db, now: () => env.now });
  // Données absentes ou trop anciennes : on n'annonce rien (jamais d'heure inventée ni reprise d'un vieux relevé).
  if (!res.data || !res.fetchedAt || env.now.getTime() - res.fetchedAt.getTime() > OPENING_MAX_AGE_MS) return NOTHING;
  const done = await marked(env, 'game_opening_soon');
  const due = res.data.regions
    .filter((r) => env.cfg.params[OPENING_REGION_PARAMS[r.id] ?? ''] !== false && OPENING_REGION_PARAMS[r.id] !== undefined)
    .flatMap((r) => (r.nextScheduledTs ? [{ id: r.id, at: r.nextScheduledTs }] : []))
    .filter((r) => r.at > env.now.getTime() && r.at - env.now.getTime() <= lead && !done.has(`opensoon:${r.id}:${r.at}`))
    .sort((a, b) => a.at - b.at);
  if (due.length === 0) return NOTHING;
  const fields = due.flatMap((r) => {
    const unix = Math.floor(r.at / 1000);
    return [
      { name: 'Région', value: regionName(r.id), inline: true },
      { name: 'Ouverture prévue', value: `${formatParis(new Date(r.at))} (heure de Paris)\n<t:${unix}:t> dans votre fuseau`, inline: true },
      { name: 'Compte à rebours', value: `<t:${unix}:R> · ${formatCountdown(r.at - env.now.getTime()) ?? 'maintenant'}`, inline: true },
    ];
  });
  return send(
    buildEmbedMessage({
      title: due.length > 1 ? 'Ouvertures de serveurs imminentes' : 'Ouverture de serveur imminente',
      color: AUTOMATION_COLORS.brand,
      siteName: env.siteName,
      description: `Un nouveau serveur ROB RUN ouvre bientôt. Préparez-vous.\n\nHoraire planifié publié par MetaForge : il peut encore changer.\n${source('metaforge', res.fetchedAt)}`,
      fields,
      mentionRoleIds: env.cfg.roleIds,
    }),
    { regions: due.length },
    due.map((r) => `opensoon:${r.id}:${r.at}`),
  );
};

const wipeEstimate: Builder = async (env) => {
  const clan = await getClanServer(env.db);
  if (!clan || clan.closed || clan.sessionChanged || !clan.startedAt) return NOTHING;
  const est = await estimateWipe(env.db, clan.region, clan.startedAt);
  if (!est) return NOTHING;
  const left = est.likely.getTime() - env.now.getTime();
  const hours = num(env.cfg.params.hoursBefore, 24);
  if (left <= 0 || left > hours * 3_600_000) return NOTHING;
  const done = await marked(env, 'game_wipe_estimate');
  const itemKey = `wipeest:${clan.region}:${clan.serverId}`;
  if (done.has(itemKey)) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Wipe probable bientôt (estimation)',
      color: AUTOMATION_COLORS.warn,
      siteName: env.siteName,
      description: [
        `Le serveur du clan **${safe(clan.serverName, 40)}** devrait fermer vers le **${formatParis(est.likely)}** (${formatCountdown(left) ?? 'bientôt'}).`,
        `ESTIMATION d’après ${est.basedOn} serveurs déjà fermés en ${regionName(clan.region)} (durée médiane ${est.medianDays} j) : fourchette probable du ${formatParis(est.earliest)} au ${formatParis(est.latest)}. Ce n’est pas une date annoncée.`,
        'Aucune remise à zéro n’est lancée automatiquement.',
        source('metaforge', env.now),
      ].join('\n\n'),
    }),
    { serverId: clan.serverId },
    [itemKey],
  );
};

const clanClosed: Builder = async (env) => {
  const clan = await getClanServer(env.db);
  if (!clan?.closedDetectedAt || clan.sessionChanged) return NOTHING;
  const itemKey = `clanclosed:${clan.region}:${clan.serverId}:${clan.closedDetectedAt.getTime()}`;
  if ((await marked(env, 'game_clan_server_closed')).has(itemKey)) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Le serveur du clan semble fermé',
      color: AUTOMATION_COLORS.alert,
      siteName: env.siteName,
      description: [
        `Le serveur **${safe(clan.serverName, 40)}** (${regionName(clan.region)}) est constaté fermé depuis le ${formatParis(clan.closedDetectedAt)}.`,
        'Rien n’a été remis à zéro : si un Wipe a eu lieu, un administrateur principal doit le lancer lui-même, avec un second administrateur, depuis la page Sessions. Choisissez ensuite le nouveau serveur dans Renseignements.',
        source('metaforge', env.now),
      ].join('\n\n'),
    }),
    { serverId: clan.serverId },
    [itemKey],
  );
};

const news: Builder = async (env) => {
  const cached = await peekIntel<NewsItem[]>({ prisma: env.db, now: () => env.now }, 'steam:news', TTL.steamNews);
  if (!cached.data) return NOTHING;
  const since = (env.cfg.enabledSince ?? env.now).getTime();
  const onlyUpdates = env.cfg.params.onlyUpdates === true;
  const done = await marked(env, 'game_news');
  const items = cached.data
    .filter((n) => n.at >= since && !done.has(`news:${n.id}`) && (!onlyUpdates || n.isUpdate))
    .sort((a, b) => a.at - b.at)
    .slice(0, 3);
  if (items.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: items.length > 1 ? 'Nouvelles du jeu' : safe(items[0]!.title, 200),
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: [
        ...items.map((n) => `**${safe(n.title, 120)}**${n.summary ? `\n${safe(n.summary, 300)}` : ''}${n.url ? `\n${n.url}` : ''}`),
        source('steam', cached.fetchedAt),
      ].join('\n\n'),
    }),
    { news: items.length },
    items.map((n) => `news:${n.id}`),
  );
};

const summary: Builder = async (env) => {
  const o = await buildOverview({ prisma: env.db, now: () => env.now }, { live: false, newsCount: 1 });
  if (o.players.now === null && o.servers.regions.length === 0) return NOTHING;
  const open = o.servers.regions.reduce((n, r) => n + r.count, 0);
  const fields = [
    ...(o.players.now !== null ? [{ name: 'Joueurs sur Steam', value: fmtInt(o.players.now), inline: true }] : []),
    ...(o.players.change24h !== null
      ? [{ name: 'Sur 24 h', value: `${o.players.change24h > 0 ? '+' : ''}${o.players.change24h.toLocaleString('fr-FR')} %`, inline: true }]
      : []),
    ...(o.players.peak24h !== null ? [{ name: 'Pic sur 24 h', value: fmtInt(o.players.peak24h), inline: true }] : []),
    ...(open > 0
      ? [
          {
            name: 'Serveurs ouverts',
            value: o.servers.regions.map((r) => `${regionName(r.id)} : ${fmtInt(r.count)}`).join('\n'),
            inline: true,
          },
        ]
      : []),
  ];
  const stale = o.players.source.status !== 'fresh' || o.servers.source.status !== 'fresh';
  return send(
    buildEmbedMessage({
      title: 'État du jeu',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: [
        stale ? 'Certaines données sont périmées ou indisponibles.' : null,
        source('steam', o.players.source.fetchedAt),
        source('metaforge', o.servers.source.fetchedAt),
      ]
        .filter(Boolean)
        .join('\n'),
      fields,
    }),
    { players: o.players.now ?? 0 },
  );
};

const DIFFICULTY_FR: Record<string, string> = { BEGINNER: 'Débutant', INTERMEDIATE: 'Intermédiaire', EXPERT: 'Expert' };
const epochDay = (d: Date) => Math.floor((d.getTime() + 2 * 3_600_000) / 86_400_000);

/**
 * Astuce du jour : une fiche TIP publiée de l'encyclopédie (jamais d'astuce inventée), filtrée par thème et niveau. Pas de répétition :
 * chaque envoi marque `tip:c<cycle>:<slug>` ; quand toutes les fiches du filtre ont été publiées dans le cycle courant, un nouveau cycle commence.
 */
const dailyTip: Builder = async (env) => {
  const every = Math.max(1, Number(env.cfg.params.everyDays) || 1);
  if (!env.manual && every > 1 && epochDay(env.occurrence) % every !== 0) return NOTHING;
  const category = typeof env.cfg.params.category === 'string' ? env.cfg.params.category : 'all';
  const difficulty = typeof env.cfg.params.difficulty === 'string' ? env.cfg.params.difficulty : 'all';
  const tips = await env.db.knowledgeEntry.findMany({
    where: {
      kind: 'TIP',
      status: 'PUBLISHED',
      ...(category !== 'all' ? { tags: { has: category } } : {}),
      ...(difficulty !== 'all' ? { difficulty } : {}),
    },
    orderBy: { slug: 'asc' },
    select: { slug: true, nameFr: true, nameEn: true, summary: true, difficulty: true, reliability: true },
  });
  if (tips.length === 0) return NOTHING;
  const done = await marked(env, 'game_daily_tip');
  const cycle = [...done].reduce((m, k) => Math.max(m, Number(/^tip:c(\d+):/u.exec(k)?.[1] ?? 0)), 0);
  let current = cycle;
  let pool = tips.filter((t) => !done.has(`tip:c${current}:${t.slug}`));
  if (pool.length === 0) {
    current = cycle + 1;
    pool = tips;
  }
  const tip = pool[epochDay(env.occurrence) % pool.length]!;
  const level = tip.difficulty ? (DIFFICULTY_FR[tip.difficulty] ?? tip.difficulty) : null;
  return send(
    buildEmbedMessage({
      title: safe(tip.nameFr ?? tip.nameEn, 200),
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: [
        safe(tip.summary, 600),
        [`Fiche : « ${safe(tip.nameFr ?? tip.nameEn, 80)} »`, level ? `niveau ${level}` : null].filter(Boolean).join(' — '),
        `Source : encyclopédie ROB RUN du clan${tip.reliability === 'TO_CONFIRM' ? ' (information à confirmer en jeu)' : ''}`,
      ].join('\n\n'),
    }),
    { tip: tip.slug },
    [`tip:c${current}:${tip.slug}`],
  );
};

export const GAME_BUILDERS: Record<string, Builder> = {
  game_server_opened: serverOpened,
  game_opening_soon: openingSoon,
  game_wipe_estimate: wipeEstimate,
  game_clan_server_closed: clanClosed,
  game_news: news,
  game_summary: summary,
  game_daily_tip: dailyTip,
};
