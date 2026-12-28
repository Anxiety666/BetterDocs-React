import { DiscordApiError, DiscordUnavailableError } from '../discord/client';
import { describeDiscordFailure } from '../discord/failure';
import { readBotStatus } from '../bot-status/heartbeat';
import { DP, has } from './perms';
import { explainDiscordRefusal, explainInternalRefusal, type Explanation } from './explain';
import { gatewayLive } from './realtime';
import {
  buildViewer,
  getCenterSettings,
  loadSnapshot,
  visibleChannels,
  type CenterDeps,
  type ChannelView,
  type GuildSnapshot,
} from './context';
import type { CenterActor } from './context';

/**
 * Diagnostic du DISCORD CONTROL CENTER (phase 13.7.6). LECTURE SEULE : aucun message n'est envoyé, aucune donnée de Discord n'est
 * modifiée, aucun secret ni jeton n'est lu ni renvoyé. Chaque point non conforme dit ce qui ne marche pas, pourquoi et comment corriger.
 */
export type DiagnosticStatus = 'ok' | 'warn' | 'fail' | 'unknown';

export interface DiagnosticCheck {
  id: string;
  group: 'configuration' | 'bot' | 'permissions' | 'liaison' | 'automatisation' | 'base';
  label: string;
  status: DiagnosticStatus;
  /** Valeur lue (non sensible). */
  detail: string;
  help?: Explanation;
}

export interface DiagnosticReport {
  generatedAt: string;
  /** Vrai seulement si aucun point n'est en échec. */
  healthy: boolean;
  checks: DiagnosticCheck[];
  /** Salons visibles par l'administrateur où l'envoi n'est pas possible, avec la raison (sans identifiant technique brut). */
  channels: { id: string; name: string; canSend: boolean; reasons: string[] }[];
  recentErrors: { at: string; action: string; channelId: string; code: string; help: Explanation | null }[];
  latencyMs: number | null;
  /** Rappel de ce qui n'est PAS vérifiable depuis le site. */
  notVerifiable: string[];
}

const ok = (id: string, group: DiagnosticCheck['group'], label: string, detail: string): DiagnosticCheck => ({
  id,
  group,
  label,
  status: 'ok',
  detail,
});
const bad = (
  id: string,
  group: DiagnosticCheck['group'],
  label: string,
  status: Exclude<DiagnosticStatus, 'ok'>,
  detail: string,
  help: Explanation,
): DiagnosticCheck => ({ id, group, label, status, detail, help });

const BOT_GUILD_NEEDS: [string, bigint][] = [
  ['Voir les salons', DP.VIEW_CHANNEL],
  ['Envoyer des messages', DP.SEND_MESSAGES],
  ['Intégrer des liens', DP.EMBED_LINKS],
  ['Joindre des fichiers', DP.ATTACH_FILES],
  ['Lire l’historique des messages', DP.READ_MESSAGE_HISTORY],
  ['Ajouter des réactions', DP.ADD_REACTIONS],
];

function botGuildPerms(snap: GuildSnapshot, guildId: string): bigint {
  const byId = new Map(snap.roles.map((r) => [r.id, r]));
  const n = (v: string | undefined) => (v && /^\d{1,20}$/.test(v) ? BigInt(v) : 0n);
  let p = n(byId.get(guildId)?.permissions);
  for (const id of snap.botRoleIds) p |= n(byId.get(id)?.permissions);
  return snap.ownerId === snap.botId ? (1n << 64n) - 1n : p;
}

/** Raisons pour lesquelles l'administrateur ne peut pas écrire dans ce salon (vide = il peut). */
function sendBlockers(c: ChannelView, settings: { sendEnabled: boolean }, canSendPerm: boolean): string[] {
  const r: string[] = [];
  if (c.container) r.push('ce type de salon ne contient pas de messages (catégorie ou forum) : ouvrez un fil ou un salon texte');
  if (!settings.sendEnabled) r.push('l’envoi est désactivé dans les réglages du centre');
  if (!canSendPerm) r.push('votre rôle du site n’a pas la permission « Envoyer des messages »');
  if (c.blocked) r.push('le salon est exclu du centre');
  if ((c.archived || c.locked) && c.kind === 'thread') r.push('le fil est archivé ou verrouillé');
  if (!c.container) {
    if (!c.access.bot.read) r.push('le bot ne peut pas lire ce salon (Voir le salon + Lire l’historique)');
    if (!c.access.bot.send && !((c.archived || c.locked) && c.kind === 'thread')) r.push('le bot ne peut pas écrire dans ce salon');
    if (!c.access.you.send && !((c.archived || c.locked) && c.kind === 'thread'))
      r.push('vous n’avez pas le droit d’écrire dans ce salon sur Discord');
  }
  return r;
}

const EXPECTED_TABLES = [
  'DiscordCenterSettings',
  'DiscordCenterMessage',
  'DiscordCenterDraft',
  'DiscordCenterEvent',
  'DiscordCenterPref',
  'ModerationCase',
  'ManagerSettings',
  'ManagerAction',
  'AutomationSmart',
  'AutomationRun',
  'BotHeartbeat',
];

export async function runCenterDiagnostic(
  deps: CenterDeps,
  actor: CenterActor,
  can: { send: boolean },
  opts: { automationVisible?: boolean } = {},
): Promise<DiagnosticReport> {
  const now = deps.now();
  const checks: DiagnosticCheck[] = [];
  const notVerifiable = [
    'Les intents réellement demandés par le processus du bot ne sont pas lisibles depuis le site : seule leur activation dans le portail développeur l’est. Un bot connecté (signal de vie) prouve que Discord a accepté ses intents.',
    'La latence de la passerelle (Gateway) n’est pas remontée par le bot : seule la latence de l’API REST, mesurée à l’instant, est affichée.',
    'Ce diagnostic ne publie aucun message : l’envoi réel n’est prouvé qu’en envoyant un message dans un salon de test.',
  ];

  // 1. Configuration du serveur ---------------------------------------------------------------------------------------------
  if (!/^\d{17,20}$/.test(deps.guildId))
    checks.push(
      bad('guild-id', 'configuration', 'Identifiant du serveur', 'fail', 'DISCORD_GUILD_ID invalide', {
        what: 'Le serveur Discord configuré n’est pas valide.',
        why: 'DISCORD_GUILD_ID doit être un identifiant numérique de 17 à 20 chiffres.',
        how: 'Discord : Paramètres utilisateur, Avancés, activez le mode développeur ; clic droit sur le serveur, « Copier l’identifiant du serveur ». Collez-le dans DISCORD_GUILD_ID du site et du bot.',
      }),
    );
  else checks.push(ok('guild-id', 'configuration', 'Identifiant du serveur', `se termine par …${deps.guildId.slice(-4)}`));

  // 2. Jeton du bot et latence REST ------------------------------------------------------------------------------------------
  let latencyMs: number | null = null;
  let botId: string | null = null;
  let botName = '';
  try {
    const t0 = Date.now();
    const bot = await deps.discord.getBotUser();
    latencyMs = Date.now() - t0;
    if (!bot) checks.push(bad('token', 'bot', 'Jeton du bot', 'fail', 'refusé par Discord (401)', explainDiscordRefusal(401, null)));
    else {
      botId = bot.id;
      botName = bot.username;
      checks.push(ok('token', 'bot', 'Jeton du bot', `accepté : bot « ${bot.username} »`));
      checks.push(
        latencyMs > 1500
          ? bad('latency', 'bot', 'Latence de l’API Discord', 'warn', `${latencyMs} ms`, {
              what: 'L’API de Discord répond lentement.',
              why: 'Réseau chargé ou incident côté Discord.',
              how: 'Patientez ; si cela persiste, consultez discordstatus.com.',
            })
          : ok('latency', 'bot', 'Latence de l’API Discord', `${latencyMs} ms (REST)`),
      );
    }
  } catch (e) {
    checks.push(
      bad(
        'token',
        'bot',
        'Jeton du bot',
        'fail',
        e instanceof DiscordUnavailableError ? 'Discord injoignable depuis le site' : 'erreur inattendue',
        e instanceof DiscordUnavailableError
          ? {
              what: 'Le site ne peut pas joindre Discord.',
              why: 'Pas de connexion sortante vers discord.com (réseau, pare-feu, proxy) ou Discord indisponible.',
              how: 'Vérifiez la connexion Internet du serveur du site. Sur Windows : testez https://discord.com/api/v10/gateway dans un navigateur ; autorisez le trafic sortant HTTPS.',
            }
          : explainDiscordRefusal(null, null),
      ),
    );
  }

  // 3. Serveur accessible, bot membre ------------------------------------------------------------------------------------------
  let snap: GuildSnapshot | null = null;
  try {
    const info = await deps.discord.getGuildInfo(deps.guildId);
    if (!info)
      checks.push(
        bad('guild', 'configuration', 'Serveur accessible au bot', 'fail', 'le bot n’est pas membre de ce serveur', {
          what: 'Le bot n’est pas présent sur le serveur configuré.',
          why: 'Soit le bot n’a jamais été invité, soit DISCORD_GUILD_ID désigne un autre serveur.',
          how: 'Invitez le bot sur le serveur de test (portail développeur, OAuth2, générateur d’URL : scope « bot », sans droit Administrateur) et vérifiez DISCORD_GUILD_ID.',
        }),
      );
    else {
      checks.push(ok('guild', 'configuration', 'Serveur accessible au bot', `« ${info.name} »`));
      try {
        snap = await loadSnapshot(deps, { fresh: true });
      } catch (e) {
        const d = describeDiscordFailure(e);
        checks.push(
          bad(
            'snapshot',
            'bot',
            'Lecture des salons, rôles et émojis',
            'fail',
            `${d.label} : ${d.route ?? 'appel inconnu'}${d.status ? ` · HTTP ${d.status}` : ''}`,
            {
              what: d.what,
              why: `${d.why} (${d.detail})`,
              how: d.how,
            },
          ),
        );
      }
      // Même lecture que SMART AUTOMATION, annonces, opérations et notifications (liste des salons texte) : l'écart éventuel est visible ici.
      try {
        const list = await deps.discord.listGuildTextChannels(deps.guildId);
        const skipped = deps.discord.lastChannelListSkipped;
        checks.push(
          skipped > 0
            ? bad(
                'channels-list',
                'bot',
                'Liste des salons des automatisations',
                'warn',
                `${list.length} salon(s) lisible(s), ${skipped} écarté(s)`,
                {
                  what: 'Certains éléments renvoyés par Discord sont illisibles pour le site.',
                  why: 'Ils sont écartés par prudence (un salon dont les règles d’accès sont illisibles n’est jamais proposé).',
                  how: 'Transmettez ce diagnostic : les autres salons restent utilisables.',
                },
              )
            : ok('channels-list', 'bot', 'Liste des salons des automatisations', `${list.length} salon(s) texte lisible(s)`),
        );
      } catch (e) {
        const d = describeDiscordFailure(e);
        checks.push(
          bad(
            'channels-list',
            'bot',
            'Liste des salons des automatisations',
            'fail',
            `${d.label} : ${d.route ?? 'appel inconnu'}${d.status ? ` · HTTP ${d.status}` : ''}`,
            {
              what: d.what,
              why: `${d.why} (${d.detail})`,
              how: d.how,
            },
          ),
        );
      }
    }
  } catch (e) {
    const f = e instanceof DiscordApiError ? explainDiscordRefusal(e.status, e.discordCode ?? null) : explainDiscordRefusal(503, null);
    checks.push(bad('guild', 'configuration', 'Serveur accessible au bot', 'fail', 'lecture impossible', f));
  }

  // 4. Droits du bot au niveau du serveur ------------------------------------------------------------------------------------------
  if (snap) {
    const perms = botGuildPerms(snap, deps.guildId);
    const admin = has(perms, 1n << 3n) && snap.ownerId !== snap.botId;
    const missing = BOT_GUILD_NEEDS.filter(([, bit]) => !has(perms, bit)).map(([n]) => n);
    checks.push(
      missing.length === 0
        ? ok('bot-perms', 'permissions', 'Droits du bot sur le serveur', `${BOT_GUILD_NEEDS.length} droits requis présents`)
        : bad('bot-perms', 'permissions', 'Droits du bot sur le serveur', 'fail', `manquants : ${missing.join(', ')}`, {
            what: 'Le rôle du bot n’a pas tous les droits nécessaires.',
            why: 'Sans eux, Discord refuse l’envoi (erreur 50013) même si le site l’autorise.',
            how: 'Discord : Paramètres du serveur, Rôles, rôle d’El Zobbot : activez les droits listés. Placez ce rôle au-dessus des rôles que le bot doit gérer.',
          }),
    );
    if (admin)
      checks.push(
        bad('bot-admin', 'permissions', 'Droit Administrateur du bot', 'warn', 'le bot possède le droit Administrateur', {
          what: 'Le bot est Administrateur.',
          why: 'Ce droit contourne toutes les règles de salon et n’est pas recommandé : le site refuse d’en dépendre.',
          how: 'Retirez « Administrateur » du rôle du bot et accordez-lui seulement les droits nécessaires.',
        }),
      );
  }

  // 5. Votre accès (administrateur connecté) ---------------------------------------------------------------------------------------
  const settings = await getCenterSettings(deps.prisma);
  checks.push(
    settings.readEnabled
      ? ok('read-enabled', 'configuration', 'Lecture des salons', 'activée')
      : bad(
          'read-enabled',
          'configuration',
          'Lecture des salons',
          'fail',
          'désactivée (réglage par défaut)',
          explainInternalRefusal('module_desactive')!,
        ),
  );
  checks.push(
    settings.sendEnabled
      ? ok('send-enabled', 'configuration', 'Envoi de messages', 'activé')
      : bad(
          'send-enabled',
          'configuration',
          'Envoi de messages',
          'fail',
          'désactivé (réglage par défaut)',
          explainInternalRefusal('module_desactive')!,
        ),
  );
  checks.push(
    can.send
      ? ok('site-perm', 'permissions', 'Votre permission du site « Envoyer des messages »', 'accordée')
      : bad('site-perm', 'permissions', 'Votre permission du site « Envoyer des messages »', 'fail', 'non accordée à vos rôles', {
          what: 'Votre rôle n’a pas la permission d’envoyer des messages depuis le site.',
          why: 'La permission « Discord : envoyer des messages » n’est jamais accordée automatiquement.',
          how: 'Un administrateur principal l’accorde à votre rôle : Administration, Rôles et permissions.',
        }),
  );

  const channels: DiagnosticReport['channels'] = [];
  if (snap) {
    const viewer = await buildViewer(deps, actor, {});
    if ('ok' in viewer) {
      checks.push(
        bad(
          'actor',
          'permissions',
          'Votre compte sur le serveur',
          'fail',
          viewer.message,
          explainInternalRefusal(viewer.code) ?? explainDiscordRefusal(null, null),
        ),
      );
    } else {
      const list = visibleChannels(viewer, actor.discordId);
      const texts = list.filter((c) => c.kind !== 'category');
      for (const c of texts) {
        const reasons = sendBlockers(c, settings, can.send);
        channels.push({ id: c.id, name: c.name, canSend: reasons.length === 0, reasons });
      }
      const sendable = channels.filter((c) => c.canSend).length;
      checks.push(
        sendable > 0
          ? ok('channels', 'permissions', 'Salons où vous pouvez écrire', `${sendable} sur ${texts.length} salons visibles`)
          : bad(
              'channels',
              'permissions',
              'Salons où vous pouvez écrire',
              texts.length === 0 ? 'fail' : 'fail',
              `aucun sur ${texts.length} salons visibles`,
              {
                what: texts.length === 0 ? 'Vous ne voyez aucun salon.' : 'Aucun salon ne permet l’envoi pour le moment.',
                why:
                  texts.length === 0
                    ? 'Votre compte ne voit aucun salon via ses rôles Discord, ou le bot n’en voit aucun.'
                    : 'Chaque salon cumule une ou plusieurs raisons (voir la liste détaillée ci-dessous).',
                how: 'Corrigez d’abord les points en rouge ci-dessus ; la liste des salons donne la raison précise de chaque refus.',
              },
            ),
      );
    }
  }

  // 6. Intents (portail développeur) ---------------------------------------------------------------------------------------------
  try {
    const app = await deps.discord.getBotApplication();
    if (!app)
      checks.push(
        bad('intents', 'bot', 'Intents privilégiés (portail)', 'unknown', 'application illisible', explainDiscordRefusal(401, null)),
      );
    else {
      const content = app.flags & (1 << 18) ? 'activé' : app.flags & (1 << 19) ? 'limité' : 'désactivé';
      const members = app.flags & (1 << 14) ? 'activé' : app.flags & (1 << 15) ? 'limité' : 'désactivé';
      checks.push(
        members === 'désactivé'
          ? bad('intents-members', 'bot', 'Intent « Server Members »', 'fail', 'désactivé dans le portail', {
              what: 'L’intent « Server Members » est désactivé.',
              why: 'Le bot ne peut pas se connecter sans lui (Discord ferme la connexion : erreur 4014) et la synchronisation des membres est impossible.',
              how: 'Portail développeur Discord, votre application, onglet Bot : activez « Server Members Intent », puis redémarrez le bot.',
            })
          : ok('intents-members', 'bot', 'Intent « Server Members »', members),
      );
      checks.push(
        content === 'désactivé'
          ? bad(
              'intents-content',
              'bot',
              'Intent « Message Content » (lecture du texte des messages)',
              'warn',
              'désactivé dans le portail',
              {
                what: 'Le contenu des messages des membres n’est pas lisible.',
                why: 'L’envoi n’en dépend pas ; seule la lecture affiche « contenu masqué » pour les messages des autres.',
                how: 'Portail développeur, onglet Bot : activez « Message Content Intent » si vous voulez lire le texte des messages.',
              },
            )
          : ok('intents-content', 'bot', 'Intent « Message Content »', content),
      );
    }
  } catch {
    checks.push(bad('intents', 'bot', 'Intents privilégiés (portail)', 'unknown', 'lecture impossible', explainDiscordRefusal(503, null)));
  }

  // 7. Liaison site ↔ bot (base partagée) -----------------------------------------------------------------------------------------
  try {
    const st = await readBotStatus(deps.prisma);
    if (st.reason === 'never_seen')
      checks.push(
        bad('bot-heartbeat', 'liaison', 'Signal de vie du bot', 'fail', 'aucun signal enregistré', {
          what: 'Le processus du bot n’a jamais écrit dans la base.',
          why: 'Le bot n’est pas démarré, ou il utilise une autre base que le site.',
          how: 'Démarrez le bot (npm run dev:bot, ou le script de recette Windows) avec le MÊME DATABASE_URL que le site. L’envoi depuis le site ne dépend pas du bot, mais le temps réel et les boutons de salon, si.',
        }),
      );
    else if (st.state === 'unknown')
      checks.push(
        bad(
          'bot-heartbeat',
          'liaison',
          'Signal de vie du bot',
          'warn',
          `dernier signal il y a ${Math.round(st.heartbeatAgeSeconds ?? 0)} s`,
          {
            what: 'Le bot ne donne plus de nouvelles.',
            why: 'Le dernier signal est trop ancien : le processus est arrêté ou bloqué.',
            how: 'Redémarrez le bot et consultez sa console.',
          },
        ),
      );
    else if (st.state === 'disconnected')
      checks.push(
        bad('bot-heartbeat', 'liaison', 'Passerelle (Gateway) du bot', 'fail', 'processus actif mais déconnecté de Discord', {
          what: 'Le bot tourne mais n’est pas connecté à Discord.',
          why: 'Jeton refusé, intent privilégié désactivé, ou réseau coupé.',
          how: 'Regardez la console du bot : une erreur « Used disallowed intents » signale un intent à activer dans le portail ; « invalid token » un jeton à remplacer.',
        }),
      );
    else
      checks.push(
        ok(
          'bot-heartbeat',
          'liaison',
          'Passerelle (Gateway) du bot',
          `connecté, dernier signal il y a ${Math.round(st.heartbeatAgeSeconds ?? 0)} s, version ${st.version ?? '?'}`,
        ),
      );
    if (st.syncState === 'error')
      checks.push(
        bad('bot-sync', 'liaison', 'Dernière synchronisation des membres', 'warn', st.lastSyncError ?? 'erreur', {
          what: 'La dernière synchronisation du bot a échoué.',
          why: 'Voir le message (déjà nettoyé de tout secret).',
          how: 'Corrigez la cause indiquée ; le bot réessaie seul avec un délai croissant.',
        }),
      );
  } catch {
    checks.push(
      bad('bot-heartbeat', 'liaison', 'Signal de vie du bot', 'unknown', 'lecture impossible', {
        what: 'La table du signal de vie est illisible.',
        why: 'Migrations non appliquées ou droits de base insuffisants.',
        how: 'Exécutez les migrations (npm run db:migrate:deploy).',
      }),
    );
  }
  const live = await gatewayLive(deps.prisma, now).catch(() => false);
  checks.push(
    live
      ? ok('realtime', 'liaison', 'Temps réel (événements du bot)', 'actif')
      : bad('realtime', 'liaison', 'Temps réel (événements du bot)', 'warn', 'inactif : actualisation par interrogation (6 s)', {
          what: 'Le flux temps réel n’est pas alimenté.',
          why: 'Le bot est arrêté, ou DISCORD_CENTER_GATEWAY n’est pas à « on » côté bot (réglage par défaut).',
          how: 'Définissez DISCORD_CENTER_GATEWAY=on dans l’environnement du bot puis redémarrez-le. Sans lui, le centre fonctionne par interrogation.',
        }),
  );

  // 8. Automatisations ---------------------------------------------------------------------------------------------------------------
  if (opts.automationVisible !== false) {
    try {
      const [stopped, failed, scheduledFailed] = await Promise.all([
        deps.prisma.automationSmart.count({ where: { autoStoppedAt: { not: null }, archivedAt: null } }),
        deps.prisma.automationRun.count({ where: { status: 'FAILED', createdAt: { gt: new Date(now.getTime() - 7 * 86_400_000) } } }),
        deps.prisma.automationRun.count({ where: { status: 'PENDING', nextAttemptAt: { lt: new Date(now.getTime() - 3_600_000) } } }),
      ]);
      checks.push(
        stopped + failed + scheduledFailed === 0
          ? ok('automation', 'automatisation', 'SMART AUTOMATION', 'aucune automatisation arrêtée ni en échec (7 jours)')
          : bad(
              'automation',
              'automatisation',
              'SMART AUTOMATION',
              'warn',
              `${stopped} arrêtée(s), ${failed} échec(s) sur 7 jours, ${scheduledFailed} en retard`,
              {
                what: 'Des automatisations ont échoué ou sont arrêtées.',
                why: 'Après 5 échecs consécutifs une automatisation s’arrête seule ; un envoi peut aussi attendre un bot connecté.',
                how: 'Administration, Automatisation : ouvrez la carte concernée, lisez le diagnostic, corrigez le salon ou les droits puis reprenez-la.',
              },
            ),
      );
    } catch {
      checks.push(
        bad('automation', 'automatisation', 'SMART AUTOMATION', 'unknown', 'lecture impossible', explainDiscordRefusal(null, null)),
      );
    }
  }

  // 9. Base de données (tables attendues) -------------------------------------------------------------------------------------------
  try {
    const rows = await deps.prisma.$queryRaw<{ t: string; ok: boolean }[]>`
      SELECT t, to_regclass('public."' || t || '"') IS NOT NULL AS ok FROM unnest(${EXPECTED_TABLES}::text[]) AS t`;
    const missing = rows.filter((r) => !r.ok).map((r) => r.t);
    checks.push(
      missing.length === 0
        ? ok('migrations', 'base', 'Tables du centre et du gestionnaire', `${rows.length} tables présentes`)
        : bad('migrations', 'base', 'Tables du centre et du gestionnaire', 'fail', `manquantes : ${missing.join(', ')}`, {
            what: 'Des migrations de base de données manquent.',
            why: 'La base n’est pas à jour par rapport au code.',
            how: 'Exécutez npm run db:migrate:deploy (ou db:migrate:safe, qui sauvegarde avant), puis redémarrez le site et le bot.',
          }),
    );
  } catch {
    checks.push(
      bad('migrations', 'base', 'Tables du centre et du gestionnaire', 'unknown', 'lecture impossible', explainDiscordRefusal(null, null)),
    );
  }

  // 10. Dernières erreurs d'envoi -----------------------------------------------------------------------------------------------------
  const recent = await deps.prisma.discordCenterMessage
    .findMany({
      where: { status: 'FAILED' },
      orderBy: { updatedAt: 'desc' },
      take: 10,
      select: { updatedAt: true, action: true, channelId: true, errorCode: true },
    })
    .catch(() => []);
  const recentErrors = recent.map((r) => ({
    at: r.updatedAt.toISOString(),
    action: r.action,
    channelId: r.channelId,
    code: r.errorCode ?? 'inconnu',
    help: explainInternalRefusal(r.errorCode ?? '') ?? (r.errorCode === 'refuse_par_discord' ? explainDiscordRefusal(400, 50035) : null),
  }));
  if (botId === null && botName === '')
    notVerifiable.push('Le jeton n’a pas pu être validé : les autres lectures Discord sont donc ignorées.');

  return {
    generatedAt: now.toISOString(),
    healthy: checks.every((c) => c.status !== 'fail'),
    checks,
    channels: channels.slice(0, 200),
    recentErrors,
    latencyMs,
    notVerifiable,
  };
}
