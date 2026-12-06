import { ConfigError, loadWebConfig, snowflakeSchema } from '../config';
import { DiscordApiError, DiscordClient, DiscordUnavailableError } from '../discord/client';
import { botInviteUrl } from '../discord-commands/invite';
import { MAX_PRINCIPAL_ADMINS, resolvePrincipalAdmins } from '../principal-admins';
import type { CheckGroup, CheckResult, DoctorOptions } from './types';

/** Drapeaux de l'application Discord (champ `flags`) : intents privilégiés activés dans le portail. */
export const APP_FLAGS = {
  GATEWAY_PRESENCE: 1 << 12,
  GATEWAY_PRESENCE_LIMITED: 1 << 13,
  GATEWAY_GUILD_MEMBERS: 1 << 14,
  GATEWAY_GUILD_MEMBERS_LIMITED: 1 << 15,
  GATEWAY_MESSAGE_CONTENT: 1 << 18,
  GATEWAY_MESSAGE_CONTENT_LIMITED: 1 << 19,
} as const;

const PLACEHOLDER = /(change[-_ ]?me|your[-_ ]|exemple|example|xxxx|<[^>]*>)/i;
const REDIRECT_PATH = '/api/auth/callback';

interface VarSpec {
  name: string;
  secret: boolean;
  /** Où trouver la valeur (formulation pour un débutant). */
  where: string;
}

const REQUIRED_VARS: VarSpec[] = [
  {
    name: 'DISCORD_CLIENT_ID',
    secret: false,
    where: 'Portail Discord > votre application > « General Information » > « Application ID » (bouton Copier).',
  },
  {
    name: 'DISCORD_CLIENT_SECRET',
    secret: true,
    where: 'Portail Discord > « OAuth2 » > « Client Secret » > bouton « Reset Secret » (la valeur n’est affichée qu’une seule fois).',
  },
  {
    name: 'DISCORD_BOT_TOKEN',
    secret: true,
    where: 'Portail Discord > « Bot » > bouton « Reset Token » (la valeur n’est affichée qu’une seule fois).',
  },
  {
    name: 'DISCORD_GUILD_ID',
    secret: false,
    where: 'Discord (mode développeur activé) > clic droit sur l’icône de votre serveur > « Copier l’identifiant du serveur ».',
  },
  { name: 'DISCORD_REDIRECT_URI', secret: false, where: 'En développement : http://localhost:3000/api/auth/callback' },
  { name: 'SESSION_SECRET', secret: true, where: 'Générez-le vous-même avec la commande : openssl rand -base64 48' },
  { name: 'DATABASE_URL', secret: true, where: 'Voir le guide d’installation (étape « base de données »).' },
];

function present(env: DoctorOptions['env'], name: string): string | undefined {
  const v = env[name];
  return v === undefined || v.trim() === '' ? undefined : v.trim();
}

/** Décrit l'URL de base de données SANS identifiants. */
export function describeDatabaseUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || '5432'}${u.pathname}`;
  } catch {
    return '(adresse illisible)';
  }
}

function entropyWarning(secret: string): boolean {
  return new Set(secret).size < 12;
}

const ADMIN_WHERE =
  'Discord (mode développeur activé) > clic droit sur votre propre pseudo > « Copier l’identifiant de l’utilisateur ». Pour plusieurs administrateurs principaux : ADMIN_DISCORD_USER_IDS=id1,id2,id3 (séparés par des virgules).';

/** Administrateurs principaux : `ADMIN_DISCORD_USER_IDS` (liste) ou, seule, l'ancienne `ADMIN_DISCORD_USER_ID`. Jamais de valeur dans un message d'erreur. */
function checkAdminVariables(env: DoctorOptions['env']): CheckResult[] {
  const group: CheckGroup = 'Configuration';
  const r = resolvePrincipalAdmins({
    ADMIN_DISCORD_USER_IDS: present(env, 'ADMIN_DISCORD_USER_IDS'),
    ADMIN_DISCORD_USER_ID: present(env, 'ADMIN_DISCORD_USER_ID'),
  });
  const raw = [present(env, 'ADMIN_DISCORD_USER_IDS'), present(env, 'ADMIN_DISCORD_USER_ID')];
  if (raw.some((v) => v !== undefined && PLACEHOLDER.test(v))) {
    return [
      {
        group,
        title: r.source === 'list' ? 'ADMIN_DISCORD_USER_IDS' : 'ADMIN_DISCORD_USER_ID',
        status: 'fail',
        detail: 'contient encore la valeur d’exemple',
        hint: `Remplacez-la par les vraies valeurs. ${ADMIN_WHERE}`,
      },
    ];
  }
  if (r.source === 'none') {
    return [
      {
        group,
        title: 'ADMIN_DISCORD_USER_ID',
        status: 'fail',
        detail:
          'absent ou vide : renseignez ADMIN_DISCORD_USER_IDS (un ou plusieurs identifiants séparés par des virgules) ou, à défaut, l’ancienne ADMIN_DISCORD_USER_ID',
        hint: `À renseigner dans le fichier .env. ${ADMIN_WHERE}`,
      },
    ];
  }
  const title = r.source === 'list' ? 'ADMIN_DISCORD_USER_IDS' : 'ADMIN_DISCORD_USER_ID';
  const out: CheckResult[] = [];
  if (r.issues.length > 0) {
    out.push({
      group,
      title,
      status: 'fail',
      detail: r.issues.join(' ; '),
      hint: `Vous avez peut-être copié un nom ou un jeton au lieu de l’identifiant. ${ADMIN_WHERE}`,
    });
    return out;
  }
  const count = r.ids.length;
  out.push({
    group,
    title,
    status: 'ok',
    detail:
      r.source === 'legacy'
        ? `${r.ids[0]} (ancienne variable, toujours acceptée : un seul administrateur principal)`
        : `${count} administrateur${count > 1 ? 's' : ''} principa${count > 1 ? 'ux' : 'l'} : ${r.ids.join(', ')}`,
  });
  if (r.legacyIgnored) {
    out.push({
      group,
      title: 'ADMIN_DISCORD_USER_ID',
      status: 'warn',
      detail: 'ignorée : ADMIN_DISCORD_USER_IDS est renseignée et fait foi (pas d’union des deux)',
      hint: 'Supprimez l’ancienne variable ADMIN_DISCORD_USER_ID du fichier .env, ou ajoutez son identifiant à ADMIN_DISCORD_USER_IDS.',
    });
  }
  if (count > 1 && count > MAX_PRINCIPAL_ADMINS / 2) {
    out.push({
      group,
      title: 'Nombre d’administrateurs principaux',
      status: 'warn',
      detail: `${count} administrateurs principaux : chacun détient TOUS les droits, hors hiérarchie`,
      hint: 'Gardez cette liste aussi courte que possible ; le reste du clan passe par les rôles Discord et leurs permissions.',
    });
  }
  return out;
}

function checkVariable(spec: VarSpec, env: DoctorOptions['env']): CheckResult {
  const group: CheckGroup = 'Configuration';
  const value = present(env, spec.name);
  if (!value) {
    return { group, title: spec.name, status: 'fail', detail: 'absent ou vide', hint: `À renseigner dans le fichier .env. ${spec.where}` };
  }
  if (PLACEHOLDER.test(value)) {
    return {
      group,
      title: spec.name,
      status: 'fail',
      detail: 'contient encore la valeur d’exemple',
      hint: `Remplacez-la par la vraie valeur. ${spec.where}`,
    };
  }
  const shown = (extra = '') => (spec.secret ? `renseigné (valeur masquée)${extra}` : `${value}${extra}`);
  switch (spec.name) {
    case 'DISCORD_CLIENT_ID':
    case 'DISCORD_GUILD_ID':
    case 'ADMIN_DISCORD_USER_ID':
      if (!snowflakeSchema.safeParse(value).success) {
        return {
          group,
          title: spec.name,
          status: 'fail',
          detail: 'format invalide : un identifiant Discord est un nombre de 17 à 20 chiffres',
          hint: `Vous avez peut-être copié un nom ou un jeton au lieu de l’identifiant. ${spec.where}`,
        };
      }
      return { group, title: spec.name, status: 'ok', detail: shown() };
    case 'DISCORD_CLIENT_SECRET':
      if (value.length < 16 || /\s/.test(value)) {
        return { group, title: spec.name, status: 'fail', detail: 'trop court ou contient des espaces', hint: spec.where };
      }
      return { group, title: spec.name, status: 'ok', detail: shown() };
    case 'DISCORD_BOT_TOKEN':
      if (value.length < 30)
        return { group, title: spec.name, status: 'fail', detail: 'trop court pour être un jeton de bot', hint: spec.where };
      if (!/^[\w-]{15,}\.[\w-]{4,}\.[\w-]{15,}$/.test(value)) {
        return {
          group,
          title: spec.name,
          status: 'warn',
          detail: 'renseigné, mais le format inhabituel (un jeton de bot contient normalement deux points « . »)',
          hint: 'La vérification auprès de Discord, plus bas, dira s’il est accepté.',
        };
      }
      return { group, title: spec.name, status: 'ok', detail: shown() };
    case 'SESSION_SECRET':
      if (value.length < 32)
        return { group, title: spec.name, status: 'fail', detail: 'trop court (32 caractères minimum)', hint: spec.where };
      if (entropyWarning(value)) {
        return { group, title: spec.name, status: 'warn', detail: 'peu varié : ce secret est facile à deviner', hint: spec.where };
      }
      return { group, title: spec.name, status: 'ok', detail: shown() };
    case 'DATABASE_URL':
      if (!/^postgres(ql)?:\/\//.test(value)) {
        return { group, title: spec.name, status: 'fail', detail: 'doit commencer par postgresql://', hint: spec.where };
      }
      return { group, title: spec.name, status: 'ok', detail: `renseigné (base ${describeDatabaseUrl(value)}, identifiants masqués)` };
    default:
      return { group, title: spec.name, status: 'ok', detail: shown() };
  }
}

function checkRedirectUri(env: DoctorOptions['env']): CheckResult[] {
  const group: CheckGroup = 'Configuration';
  const raw = present(env, 'DISCORD_REDIRECT_URI');
  if (!raw) return [];
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return [
      {
        group,
        title: 'Adresse de retour OAuth2',
        status: 'fail',
        detail: 'DISCORD_REDIRECT_URI n’est pas une adresse valide',
        hint: 'Exemple : http://localhost:3000/api/auth/callback',
      },
    ];
  }
  const out: CheckResult[] = [];
  const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname);
  const prod = env.NODE_ENV === 'production';
  if (url.pathname !== REDIRECT_PATH) {
    out.push({
      group,
      title: 'Adresse de retour OAuth2',
      status: 'fail',
      detail: `le chemin est « ${url.pathname} » au lieu de « ${REDIRECT_PATH} »`,
      hint: `Le site ne traite le retour de Discord qu’à cette adresse. Utilisez ${url.origin}${REDIRECT_PATH}`,
    });
  } else if (url.search || url.hash) {
    out.push({
      group,
      title: 'Adresse de retour OAuth2',
      status: 'fail',
      detail: 'ne doit contenir ni « ? » ni « # »',
      hint: `Utilisez exactement ${url.origin}${REDIRECT_PATH}`,
    });
  } else if (url.protocol === 'http:' && !isLocal) {
    out.push({
      group,
      title: 'Adresse de retour OAuth2',
      status: prod ? 'fail' : 'warn',
      detail: 'HTTP sans HTTPS pour un site qui n’est pas local',
      hint: 'En production, HTTPS est obligatoire (les cookies de session sont « Secure »).',
    });
  } else if (prod && url.protocol !== 'https:') {
    out.push({
      group,
      title: 'Adresse de retour OAuth2',
      status: 'fail',
      detail: 'HTTPS obligatoire en production',
      hint: 'Utilisez une adresse https://…',
    });
  } else {
    out.push({
      group,
      title: 'Adresse de retour OAuth2',
      status: 'ok',
      detail: `${url.origin}${REDIRECT_PATH} — doit être déclarée À L’IDENTIQUE dans le portail Discord (OAuth2 > Redirects)`,
    });
  }
  return out;
}

function checkOptionalVariables(env: DoctorOptions['env']): CheckResult[] {
  const group: CheckGroup = 'Configuration';
  const out: CheckResult[] = [];
  if (present(env, 'PERMISSIONS_STALE_GRACE_SECONDS')) {
    out.push({
      group,
      title: 'PERMISSIONS_STALE_GRACE_SECONDS',
      status: 'warn',
      detail: 'cette variable n’a plus aucun effet (la tolérance d’une heure a été supprimée)',
      hint: 'Vous pouvez la retirer du fichier .env.',
    });
  }
  if (present(env, 'DISCORD_API_BASE_URL') || present(env, 'DISCORD_AUTHORIZE_URL')) {
    out.push({
      group,
      title: 'DISCORD_API_BASE_URL / DISCORD_AUTHORIZE_URL',
      status: env.NODE_ENV === 'production' ? 'fail' : 'warn',
      detail: 'les adresses de Discord sont surchargées (réservé aux tests automatisés)',
      hint: 'Retirez ces variables pour utiliser le vrai Discord.',
    });
  }
  return out;
}

/** Messages Zod de la configuration complète (noms de variables uniquement, jamais de valeurs). */
function checkFullConfig(env: DoctorOptions['env']): CheckResult | null {
  try {
    loadWebConfig(env);
    return {
      group: 'Configuration',
      title: 'Cohérence d’ensemble',
      status: 'ok',
      detail: 'la configuration est acceptée telle quelle par le site',
    };
  } catch (error) {
    if (error instanceof ConfigError) {
      return {
        group: 'Configuration',
        title: 'Cohérence d’ensemble',
        status: 'fail',
        detail: `le site refuserait de démarrer : ${error.issues.join(' ; ')}`,
        hint: 'Corrigez les variables citées, puis relancez.',
      };
    }
    return null;
  }
}

// ------------------------------------------------------------------------------------------------ base de données

const EXPECTED_TABLES = ['User', 'Session', 'DiscordRole', 'RolePermission', 'AuditLog', 'RateLimitBucket'];

async function checkDatabase(opts: DoctorOptions): Promise<CheckResult[]> {
  const group: CheckGroup = 'Base de données';
  const url = present(opts.env, 'DATABASE_URL');
  if (!url || !opts.db) {
    return [
      {
        group,
        title: 'Connexion',
        status: 'skip',
        detail: 'ignoré : DATABASE_URL absent ou invalide',
        hint: 'Corrigez d’abord la configuration.',
      },
    ];
  }
  const { db } = opts;
  try {
    await db.ping();
  } catch (error) {
    return [{ group, title: 'Connexion', status: 'fail', ...explainDbError(error, url) }];
  }
  const out: CheckResult[] = [{ group, title: 'Connexion', status: 'ok', detail: `PostgreSQL répond (${describeDatabaseUrl(url)})` }];
  try {
    const tables = new Set(await db.existingTables());
    const missing = EXPECTED_TABLES.filter((t) => !tables.has(t));
    if (missing.length > 0) {
      out.push({
        group,
        title: 'Tables',
        status: 'fail',
        detail: `tables manquantes : ${missing.join(', ')}`,
        hint: 'Appliquez les migrations : npm run db:migrate:deploy',
      });
    } else {
      out.push({ group, title: 'Tables', status: 'ok', detail: 'toutes les tables attendues existent (migrations appliquées)' });
      out.push(
        (await db.hasAuditTrigger())
          ? { group, title: 'Journal d’audit protégé', status: 'ok', detail: 'modification et suppression refusées par la base' }
          : {
              group,
              title: 'Journal d’audit protégé',
              status: 'warn',
              detail: 'la protection « ajout seul » n’est pas installée',
              hint: 'Appliquez les dernières migrations : npm run db:migrate:deploy',
            },
      );
      const c = await db.counts();
      out.push(
        c.roles === 0
          ? {
              group,
              title: 'Rôles synchronisés',
              status: 'warn',
              detail: 'aucun rôle Discord n’est encore enregistré',
              hint: 'Lancez le bot (npm run dev:bot) : il synchronise les rôles au démarrage. Sans lui, utilisez le bouton « Actualiser » de la page Permissions.',
            }
          : {
              group,
              title: 'Rôles synchronisés',
              status: 'ok',
              detail: `${c.roles} rôle(s) et ${c.users} membre(s) connus${c.lastVerifiedAt ? ` — dernière vérification : ${c.lastVerifiedAt.toISOString()}` : ''}`,
            },
      );
    }
  } catch (error) {
    out.push({ group, title: 'Lecture du schéma', status: 'fail', ...explainDbError(error, url) });
  }
  return out;
}

/** Traduit une erreur de base en message compréhensible, SANS jamais reprendre le texte brut (il peut contenir l'URL). */
function explainDbError(error: unknown, url: string): { detail: string; hint: string } {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const target = describeDatabaseUrl(url);
  switch (code) {
    case 'P1000':
      return { detail: 'identifiants refusés par PostgreSQL', hint: 'Vérifiez le nom d’utilisateur et le mot de passe dans DATABASE_URL.' };
    case 'P1001':
      return {
        detail: `PostgreSQL est injoignable à l’adresse ${target}`,
        hint: 'La base est-elle démarrée ? En local : docker compose -f docker-compose.dev.yml up -d. Vérifiez aussi l’hôte et le port dans DATABASE_URL.',
      };
    case 'P1003':
      return { detail: 'la base indiquée n’existe pas', hint: 'Créez-la, ou corrigez le nom de base à la fin de DATABASE_URL.' };
    default:
      return {
        detail: `erreur de base de données${code ? ` (code ${code})` : ''}`,
        hint: 'Vérifiez DATABASE_URL et que PostgreSQL est démarré.',
      };
  }
}

// ------------------------------------------------------------------------------------------------ Discord

type Step = (r: Omit<CheckResult, 'group'>) => void;

async function checkDiscord(opts: DoctorOptions): Promise<CheckResult[]> {
  const group: CheckGroup = 'Discord';
  const out: CheckResult[] = [];
  const add: Step = (r) => out.push({ group, ...r });
  if (opts.skipDiscord) {
    add({ title: 'Vérifications Discord', status: 'skip', detail: 'ignorées (option --hors-ligne)' });
    return out;
  }

  const env = opts.env;
  const apiBase = (present(env, 'DISCORD_API_BASE_URL') ?? 'https://discord.com/api/v10').replace(/\/$/, '');
  const doFetch = opts.fetch ?? fetch;

  // 1. Discord est-il joignable ?
  try {
    const res = await doFetch(`${apiBase}/gateway`, {
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'RobRunDoctor (diagnostic)' },
    });
    if (res.ok) add({ title: 'Accès à Discord', status: 'ok', detail: 'l’API de Discord répond' });
    else
      add({
        title: 'Accès à Discord',
        status: 'fail',
        detail: `Discord a répondu une erreur (HTTP ${res.status})`,
        hint: 'Réessayez dans quelques minutes (https://discordstatus.com).',
      });
  } catch {
    add({
      title: 'Accès à Discord',
      status: 'fail',
      detail: 'impossible de joindre discord.com depuis cette machine',
      hint: 'Vérifiez votre connexion Internet, un pare-feu ou un proxy d’entreprise. Rien d’autre ne peut être vérifié sans cela.',
    });
    return out; // inutile de poursuivre : tout échouerait pour la même raison
  }

  const token = present(env, 'DISCORD_BOT_TOKEN');
  const clientId = present(env, 'DISCORD_CLIENT_ID');
  const clientSecret = present(env, 'DISCORD_CLIENT_SECRET');
  const guildId = present(env, 'DISCORD_GUILD_ID');
  const admins = resolvePrincipalAdmins({
    ADMIN_DISCORD_USER_IDS: present(env, 'ADMIN_DISCORD_USER_IDS'),
    ADMIN_DISCORD_USER_ID: present(env, 'ADMIN_DISCORD_USER_ID'),
  });
  const redirect = present(env, 'DISCORD_REDIRECT_URI');
  const tokenUsable = Boolean(token) && !PLACEHOLDER.test(token ?? '');
  const idsValid = (...ids: (string | undefined)[]) => ids.every((id) => id !== undefined && snowflakeSchema.safeParse(id).success);

  const client = new DiscordClient({
    apiBase,
    ...(tokenUsable && token ? { botToken: token } : {}),
    fetch: doFetch,
    maxRetries: 1,
    maxWaitMs: 3_000,
    timeoutMs: 8_000,
  });

  const guard = async <T>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof DiscordApiError) {
        add({
          title: label,
          status: 'fail',
          detail: `Discord a refusé la demande (HTTP ${error.status}${error.discordCode ? `, code ${error.discordCode}` : ''})`,
          hint:
            error.status === 403
              ? 'Une permission ou un intent manque côté Discord (voir les contrôles précédents).'
              : 'Voir le guide d’installation.',
        });
      } else if (error instanceof DiscordUnavailableError) {
        add({
          title: label,
          status: 'fail',
          detail: 'Discord n’a pas répondu correctement (panne ou limite de débit)',
          hint: 'Patientez une minute puis relancez.',
        });
      } else {
        add({
          title: label,
          status: 'fail',
          detail: 'erreur inattendue pendant la vérification',
          hint: 'Relancez la commande ; si cela persiste, signalez-le.',
        });
      }
      return undefined;
    }
  };

  // 2. Jeton du bot + application associée
  let appId: string | undefined;
  let botOk = false;
  if (!tokenUsable) {
    add({
      title: 'Jeton du bot',
      status: 'skip',
      detail: 'ignoré : DISCORD_BOT_TOKEN absent ou invalide',
      hint: 'Corrigez d’abord la configuration.',
    });
  } else {
    const bot = await guard('Jeton du bot', () => client.getBotUser());
    if (bot === null) {
      add({
        title: 'Jeton du bot',
        status: 'fail',
        detail: 'Discord refuse ce jeton (401)',
        hint: 'Portail Discord > « Bot » > « Reset Token », puis copiez le NOUVEAU jeton dans DISCORD_BOT_TOKEN (l’ancien est invalidé).',
      });
    } else if (bot) {
      botOk = true;
      add({ title: 'Jeton du bot', status: 'ok', detail: `accepté — bot « ${bot.username} » (identifiant ${bot.id})` });
      const app = await guard('Application du bot', () => client.getBotApplication());
      if (app) {
        appId = app.id;
        if (clientId && app.id !== clientId) {
          add({
            title: 'Cohérence jeton / identifiant d’application',
            status: 'fail',
            detail: `le jeton appartient à l’application ${app.id}, mais DISCORD_CLIENT_ID vaut ${clientId}`,
            hint: 'Le jeton du bot et l’identifiant d’application doivent venir de LA MÊME application du portail Discord.',
          });
        } else if (clientId) {
          add({
            title: 'Cohérence jeton / identifiant d’application',
            status: 'ok',
            detail: 'le jeton du bot et DISCORD_CLIENT_ID viennent de la même application',
          });
        }
        const members = (app.flags & (APP_FLAGS.GATEWAY_GUILD_MEMBERS | APP_FLAGS.GATEWAY_GUILD_MEMBERS_LIMITED)) !== 0;
        add(
          members
            ? {
                title: 'Intent « Server Members »',
                status: 'ok',
                detail: 'activé dans le portail (nécessaire pour suivre les arrivées, départs et changements de rôles)',
              }
            : {
                title: 'Intent « Server Members »',
                status: 'fail',
                detail: 'désactivé dans le portail : le bot ne pourra pas se connecter',
                hint: 'Portail Discord > « Bot » > « Privileged Gateway Intents » > activez « SERVER MEMBERS INTENT » > Save Changes.',
              },
        );
        if (app.flags & (APP_FLAGS.GATEWAY_PRESENCE | APP_FLAGS.GATEWAY_PRESENCE_LIMITED)) {
          add({
            title: 'Intent « Presence »',
            status: 'warn',
            detail: 'activé mais inutile',
            hint: 'Désactivez-le (moindre privilège) : Portail > « Bot » > Privileged Gateway Intents.',
          });
        }
        if (app.flags & (APP_FLAGS.GATEWAY_MESSAGE_CONTENT | APP_FLAGS.GATEWAY_MESSAGE_CONTENT_LIMITED)) {
          add({
            title: 'Intent « Message Content »',
            status: 'warn',
            detail: 'activé mais inutile',
            hint: 'Désactivez-le (moindre privilège) : Portail > « Bot » > Privileged Gateway Intents.',
          });
        }
        if (app.botPublic === true) {
          add({
            title: 'Bot public',
            status: 'warn',
            detail: 'n’importe qui peut inviter ce bot sur son serveur',
            hint: 'Portail > « Bot » > désactivez « Public Bot ».',
          });
        }
        if (app.botRequireCodeGrant === true) {
          add({
            title: 'Require OAuth2 Code Grant',
            status: 'warn',
            detail: 'activé : l’invitation du bot risque d’échouer',
            hint: 'Portail > « Bot » > désactivez « Requires OAuth2 Code Grant ».',
          });
        }
        if (redirect && app.redirectUris) {
          add(
            app.redirectUris.includes(redirect)
              ? {
                  title: 'Adresse de retour déclarée dans le portail',
                  status: 'ok',
                  detail: 'DISCORD_REDIRECT_URI figure bien dans OAuth2 > Redirects',
                }
              : {
                  title: 'Adresse de retour déclarée dans le portail',
                  status: 'fail',
                  detail: `l’adresse ${redirect} n’est PAS déclarée dans le portail (${app.redirectUris.length} adresse(s) déclarée(s))`,
                  hint: 'Portail > « OAuth2 » > « Redirects » > « Add Redirect » : collez exactement la même adresse, puis « Save Changes ».',
                },
          );
        } else if (redirect) {
          add({
            title: 'Adresse de retour déclarée dans le portail',
            status: 'warn',
            detail: 'Discord ne permet pas de la vérifier automatiquement',
            hint: `Vérifiez à la main : Portail > « OAuth2 » > « Redirects » doit contenir exactement ${redirect}`,
          });
        }
      }
    }
  }

  // 3. Secret client OAuth2
  if (clientId && clientSecret && redirect && idsValid(clientId) && !PLACEHOLDER.test(clientSecret)) {
    const probe = await guard('Secret client OAuth2', () =>
      client.probeClientCredentials({ clientId, clientSecret, redirectUri: redirect }),
    );
    if (probe === 'valid') add({ title: 'Secret client OAuth2', status: 'ok', detail: 'identifiant et secret acceptés par Discord' });
    else if (probe === 'invalid') {
      add({
        title: 'Secret client OAuth2',
        status: 'fail',
        detail: 'Discord refuse le couple DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET',
        hint: 'Portail > « OAuth2 » > « Reset Secret », puis copiez la NOUVELLE valeur dans DISCORD_CLIENT_SECRET.',
      });
    }
  } else {
    add({
      title: 'Secret client OAuth2',
      status: 'skip',
      detail: 'ignoré : identifiant, secret ou adresse de retour manquant',
      hint: 'Corrigez d’abord la configuration.',
    });
  }

  // 4. Le bot est-il sur le serveur ?
  if (!botOk || guildId === undefined || !idsValid(guildId)) {
    add({
      title: 'Bot présent sur le serveur',
      status: 'skip',
      detail: 'ignoré : jeton du bot ou DISCORD_GUILD_ID invalide',
      hint: 'Corrigez d’abord les points précédents.',
    });
    return out;
  }
  const gid = guildId;
  const guild = await guard('Bot présent sur le serveur', () => client.getGuildInfo(gid));
  if (guild === null) {
    const invite = appId ?? clientId;
    add({
      title: 'Bot présent sur le serveur',
      status: 'fail',
      detail: `le bot n’est pas membre du serveur ${gid} (ou l’identifiant du serveur est faux)`,
      hint: invite
        ? `Invitez-le avec ce lien : ${botInviteUrl(invite)} — puis vérifiez DISCORD_GUILD_ID.`
        : 'Invitez le bot sur le serveur, puis vérifiez DISCORD_GUILD_ID.',
    });
    return out;
  }
  if (guild) add({ title: 'Bot présent sur le serveur', status: 'ok', detail: `oui — serveur « ${guild.name} »` });

  // 5. Rôles, membres (intent réellement fonctionnel) et administrateur principal
  const roles = await guard('Lecture des rôles', () => client.getGuildRoles(gid));
  if (roles) {
    const real = roles.filter((r) => r.id !== gid).length;
    add(
      real > 0
        ? { title: 'Lecture des rôles', status: 'ok', detail: `${real} rôle(s) lisibles sur le serveur` }
        : {
            title: 'Lecture des rôles',
            status: 'warn',
            detail: 'le serveur n’a aucun rôle (en dehors de @everyone)',
            hint: 'Créez au moins un rôle dans Discord : les permissions du site s’associent aux rôles.',
          },
    );
  }
  const list = await guard('Lecture de la liste des membres', () => client.listGuildMembers(gid, '0', 1));
  if (list)
    add({
      title: 'Lecture de la liste des membres',
      status: 'ok',
      detail: 'autorisée (l’intent « Server Members » fonctionne réellement)',
    });
  // Chaque administrateur principal doit être MEMBRE du serveur : le site refuse un non-membre, même listé.
  if (admins.issues.length === 0 && admins.ids.length > 0) {
    const many = admins.ids.length > 1;
    const states: { id: string; member: boolean | undefined }[] = [];
    for (const id of admins.ids) {
      const found = await guard(many ? `Administrateur principal n° ${states.length + 1}` : 'Administrateur principal', () =>
        client.getGuildMember(gid, id),
      );
      states.push({ id, member: found === undefined ? undefined : found !== null });
    }
    const anyMember = states.some((x) => x.member === true);
    states.forEach((st, i) => {
      if (st.member === undefined) return; // l'erreur Discord a déjà été rapportée par `guard`
      const title = many ? `Administrateur principal n° ${i + 1} (${st.id})` : 'Administrateur principal';
      if (st.member) {
        add({ title, status: 'ok', detail: 'membre du serveur : la connexion est possible' });
      } else {
        add({
          title,
          status: many && anyMember ? 'warn' : 'fail',
          detail: many
            ? 'ce compte n’est pas membre du serveur : il ne pourra pas se connecter et n’aura AUCUN droit tant qu’il n’a pas rejoint le serveur'
            : 'le compte de ADMIN_DISCORD_USER_ID n’est pas membre du serveur : il ne pourra pas se connecter',
          hint: 'Vérifiez l’identifiant (le vôtre, pas celui du bot), et que ce compte a rejoint le serveur.',
        });
      }
    });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ site web

async function checkWeb(opts: DoctorOptions): Promise<CheckResult[]> {
  const group: CheckGroup = 'Site web';
  if (opts.skipWeb) return [{ group, title: 'Disponibilité', status: 'skip', detail: 'ignorée (option --sans-site)' }];
  const redirect = present(opts.env, 'DISCORD_REDIRECT_URI');
  let base = opts.webUrl;
  if (!base && redirect) {
    try {
      base = new URL(redirect).origin;
    } catch {
      /* déjà signalé dans la configuration */
    }
  }
  if (!base)
    return [
      {
        group,
        title: 'Disponibilité',
        status: 'skip',
        detail: 'ignorée : adresse du site inconnue',
        hint: 'Renseignez DISCORD_REDIRECT_URI.',
      },
    ];
  const doFetch = opts.fetch ?? fetch;
  try {
    const res = await doFetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(5_000), redirect: 'manual' });
    if (res.status === 200)
      return [{ group, title: 'Disponibilité', status: 'ok', detail: `le site répond à ${base} et sa base de données est joignable` }];
    if (res.status === 503) {
      return [
        {
          group,
          title: 'Disponibilité',
          status: 'fail',
          detail: 'le site répond mais n’arrive pas à joindre la base de données',
          hint: 'Vérifiez DATABASE_URL du SITE et que PostgreSQL est démarré.',
        },
      ];
    }
    if (res.status === 500) {
      return [
        {
          group,
          title: 'Disponibilité',
          status: 'fail',
          detail: 'le site répond mais refuse de démarrer (configuration invalide)',
          hint: 'Consultez le terminal où tourne le site : il nomme la variable fautive (jamais sa valeur).',
        },
      ];
    }
    return [
      {
        group,
        title: 'Disponibilité',
        status: 'warn',
        detail: `réponse inattendue du site (HTTP ${res.status})`,
        hint: 'Le site tourne-t-il bien dans la même version que ce dossier ?',
      },
    ];
  } catch {
    return [
      {
        group,
        title: 'Disponibilité',
        status: 'warn',
        detail: `le site ne répond pas à ${base}`,
        hint: 'S’il n’est pas encore lancé, c’est normal : npm run dev:web (ou docker compose up -d). Si le site doit tourner, vérifiez le port et le pare-feu.',
      },
    ];
  }
}

// ------------------------------------------------------------------------------------------------ commandes Discord (phase 4)

/** État de l'enregistrement des commandes Discord (écrit par le bot). Lecture seule ; ignoré si la base n'est pas disponible. */
async function checkCommands(opts: DoctorOptions): Promise<CheckResult[]> {
  const group: CheckGroup = 'Discord';
  const title = 'Commandes Discord';
  if (!opts.db?.commandRegistration || !present(opts.env, 'DATABASE_URL')) return [];
  const clientId = present(opts.env, 'DISCORD_CLIENT_ID');
  const guildId = present(opts.env, 'DISCORD_GUILD_ID');
  const valid = (id: string | undefined): id is string => id !== undefined && snowflakeSchema.safeParse(id).success;
  const invite = valid(clientId) ? botInviteUrl(clientId, valid(guildId) ? guildId : undefined) : null;
  try {
    const reg = await opts.db.commandRegistration();
    // Aucune ligne : le bot n'a jamais tourné sur cette base (déjà signalé par « Rôles synchronisés ») : rien à ajouter ici.
    if (!reg) return [];
    if (reg.status === 'never') {
      return [
        {
          group,
          title,
          status: 'warn',
          detail: 'pas encore enregistrées sur le serveur',
          hint: 'Le bot les enregistre tout seul à son démarrage (moins d’une minute) : lancez-le (npm run dev:bot ou docker compose up -d), puis relancez ce diagnostic.',
        },
      ];
    }
    if (reg.status === 'error') {
      return [
        {
          group,
          title,
          status: 'fail',
          detail: `enregistrement en échec : ${reg.lastError ?? 'cause inconnue'}`,
          hint: invite
            ? `Le bot doit être invité avec l’autorisation « applications.commands » (sans permission de serveur) : ouvrez ${invite} — réinviter un bot déjà présent ne change rien d’autre. Le bot réessaie toutes les 5 minutes.`
            : 'Réinvitez le bot avec les autorisations « bot » et « applications.commands » (permissions = 0).',
        },
      ];
    }
    return [
      {
        group,
        title,
        status: 'ok',
        detail: `${reg.commandCount} commande(s) enregistrée(s) sur le serveur${reg.registeredAt ? ` (${reg.registeredAt.toISOString()})` : ''}`,
      },
    ];
  } catch {
    return [
      {
        group,
        title,
        status: 'warn',
        detail: 'état illisible (migrations de la phase 4 non appliquées ?)',
        hint: 'Appliquez les migrations : npm run db:migrate:deploy',
      },
    ];
  }
}

// ------------------------------------------------------------------------------------------------ orchestration

function checkNode(version: string): CheckResult {
  const major = Number(/^v?(\d+)/.exec(version)?.[1] ?? 0);
  return major >= 22
    ? { group: 'Configuration', title: 'Version de Node.js', status: 'ok', detail: version }
    : {
        group: 'Configuration',
        title: 'Version de Node.js',
        status: 'fail',
        detail: `${version} : la version 22 ou plus récente est requise`,
        hint: 'Installez Node.js 22 LTS depuis https://nodejs.org',
      };
}

/** Exécute tous les contrôles. Ne lève jamais d'exception pour un problème de configuration : tout est rapporté. */
export async function runDoctor(opts: DoctorOptions): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  results.push(checkNode(opts.nodeVersion ?? process.version));

  const anyVar =
    REQUIRED_VARS.some((v) => present(opts.env, v.name)) ||
    ['ADMIN_DISCORD_USER_IDS', 'ADMIN_DISCORD_USER_ID'].some((n) => present(opts.env, n));
  if (!anyVar) {
    results.push({
      group: 'Configuration',
      title: 'Fichier .env',
      status: 'fail',
      detail: 'aucune variable de configuration trouvée',
      hint: 'Avez-vous créé le fichier ? À la racine du projet : cp .env.example .env — puis ouvrez-le et renseignez les valeurs.',
    });
  }
  for (const spec of REQUIRED_VARS) results.push(checkVariable(spec, opts.env));
  results.push(...checkAdminVariables(opts.env));
  results.push(...checkRedirectUri(opts.env));
  results.push(...checkOptionalVariables(opts.env));
  const full = checkFullConfig(opts.env);
  if (full && (full.status === 'fail' ? results.every((r) => r.status !== 'fail' || r.group !== 'Configuration') : true))
    results.push(full);

  results.push(...(await checkDatabase(opts)));
  results.push(...(await checkDiscord(opts)));
  results.push(...(await checkCommands(opts)));
  results.push(...(await checkWeb(opts)));
  return results;
}
