#!/bin/sh
# Configure le rôle d'exécution RESTREINT `robrun_app` utilisé par le site et le bot.
#
# IDEMPOTENT et NON DESTRUCTIF : peut être relancé autant de fois que nécessaire, sur une base neuve comme sur une
# installation existante (avant ou après les migrations). Il ne supprime ni ne modifie aucune donnée, aucune table et
# aucun autre rôle ; il crée le rôle s'il manque, puis (ré)applique ses mots de passe et ses droits :
#  - SELECT, INSERT, UPDATE, DELETE sur les tables de l'application (existantes et futures) ;
#  - journal d'audit (« AuditLog ») : SELECT et INSERT uniquement ;
#  - contributions (« Contribution ») : jamais de DELETE ; révisions (« ContributionRevision ») : SELECT et INSERT uniquement ;
#  - historique des migrations (« _prisma_migrations ») : aucun droit ;
#  - ni création/suppression/modification de tables, ni TRUNCATE.
# Le propriétaire (POSTGRES_USER) ne sert qu'au service `migrate`.
#
# Deux usages, même script :
#  1. Automatique, à la première création du volume PostgreSQL (dossier docker-entrypoint-initdb.d).
#  2. Installation existante (le volume existe déjà) :
#       docker compose up -d postgres
#       docker compose run --rm migrate
#       docker compose exec -T postgres sh /docker-entrypoint-initdb.d/01-app-role.sh
#       docker compose up -d
#     Le mot de passe du rôle est celui de POSTGRES_APP_PASSWORD (variable du conteneur, jamais passée en argument).
#
# Phase 6.3 — séparation des privilèges :
#  - `robrun_app` (site) : effacement gardé, simulation des purges ; AUCUNE exécution de purge ;
#  - `robrun_bot` (bot, FACULTATIF : défini seulement si POSTGRES_BOT_PASSWORD l'est) : mêmes droits de base, mais aucun droit sur les
#    demandes, validations et réglages RGPD ; seul rôle autorisé à exécuter les purges ;
#  - `robrun_privacy` (NOLOGIN, créé par la migration) : propriétaire des fonctions gardées ;
#  - PRIVACY_ATTEST_KEY (facultative, 32 à 64 caractères) : clé d'attestation des validations, copiée dans la base (jamais lisible
#    par un rôle applicatif). Sans elle, aucune validation d'effacement ni confirmation de réglage n'est possible.
#
# Variables facultatives : APP_ROLE (défaut `robrun_app`), BOT_ROLE (défaut `robrun_bot`) — réservées aux tests automatiques.
set -eu
: "${POSTGRES_APP_PASSWORD:?POSTGRES_APP_PASSWORD est requis (voir .env)}"
: "${POSTGRES_USER:?POSTGRES_USER est requis}"
: "${POSTGRES_DB:?POSTGRES_DB est requis}"
APP_ROLE="${APP_ROLE:-robrun_app}"
BOT_ROLE="${BOT_ROLE:-robrun_bot}"

configure_role() {
  ROLE_NAME="$1" ROLE_PASSWORD="$2" ROLE_KIND="$3" psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'

\getenv app_password ROLE_PASSWORD
\getenv app_role ROLE_NAME
\getenv role_kind ROLE_KIND
SELECT (:'role_kind' = 'bot') AS is_bot \gset
\getenv owner POSTGRES_USER
\getenv dbname POSTGRES_DB

-- 1. Le rôle : créé s'il manque, puis toujours remis dans l'état voulu (mot de passe et attributs).
SELECT format('CREATE ROLE %I LOGIN', :'app_role') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_role') \gexec
ALTER ROLE :"app_role" WITH LOGIN PASSWORD :'app_password' NOCREATEDB NOCREATEROLE NOINHERIT;
-- Si un rôle du même nom avait été créé superutilisateur par erreur, on lui retire cet attribut (seul un superutilisateur
-- peut le faire : le propriétaire de l'image PostgreSQL officielle l'est ; sinon cette étape est simplement sautée).
SELECT format('ALTER ROLE %I NOSUPERUSER', :'app_role')
  WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_role' AND rolsuper)
    AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper) \gexec

-- 2. Accès à la base et au schéma (lecture de l'existant, aucune création d'objet).
GRANT CONNECT ON DATABASE :"dbname" TO :"app_role";
GRANT USAGE ON SCHEMA public TO :"app_role";
REVOKE CREATE ON SCHEMA public FROM :"app_role";

-- 3. Données : DML uniquement, sur les tables existantes puis sur celles que les futures migrations créeront.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_role";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_role";

-- 4. Exceptions (uniquement si la table existe déjà : le script peut passer avant les migrations, dont la migration
--    « hardening » applique les mêmes règles ensuite).
SELECT format('REVOKE ALL ON TABLE public."AuditLog" FROM %I; GRANT SELECT, INSERT ON TABLE public."AuditLog" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."AuditLog"') IS NOT NULL \gexec
-- Phase 13.7.4 : notifications temps réel du centre Discord (identifiants seulement) : pas de UPDATE.
SELECT format('REVOKE ALL ON TABLE public."DiscordCenterEvent" FROM %I; GRANT SELECT, INSERT, DELETE ON TABLE public."DiscordCenterEvent" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."DiscordCenterEvent"') IS NOT NULL \gexec
-- Phase 3 : historique des contributions permanent (jamais de DELETE ; révisions en ajout seul).
SELECT format('REVOKE ALL ON TABLE public."Contribution" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."Contribution" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."Contribution"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."ContributionRevision" FROM %I; GRANT SELECT, INSERT ON TABLE public."ContributionRevision" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."ContributionRevision"') IS NOT NULL \gexec
-- Phase 5 : trésorerie permanente (jamais de DELETE ; historiques, initialisations et rapprochements en ajout seul).
SELECT format('REVOKE ALL ON TABLE public."TreasuryEntry" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."TreasuryEntry" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryEntry"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryCategory" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."TreasuryCategory" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryCategory"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryEntryRevision" FROM %I; GRANT SELECT, INSERT ON TABLE public."TreasuryEntryRevision" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryEntryRevision"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryInitialization" FROM %I; GRANT SELECT, INSERT ON TABLE public."TreasuryInitialization" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryInitialization"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryReconciliation" FROM %I; GRANT SELECT, INSERT ON TABLE public."TreasuryReconciliation" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryReconciliation"') IS NOT NULL \gexec
-- Phase 6.2/6.3 : données personnelles. Historiques en ajout seul ; l'effacement et les purges ne passent QUE par des fonctions gardées.
-- La clé d'attestation n'est lisible par aucun rôle applicatif.
SELECT format('REVOKE ALL ON TABLE public."PrivacyKey" FROM %I', :'app_role') WHERE to_regclass('public."PrivacyKey"') IS NOT NULL \gexec
\if :is_bot
-- BOT : aucune écriture sur les demandes, validations, réglages, historique ; lecture des réglages et des exclusions (synchronisation).
SELECT format('REVOKE ALL ON TABLE public."PrivacyRequest", public."PrivacyRequestApproval", public."PrivacyLog", public."PrivacySettings", public."PrivacyExclusion" FROM %I', :'app_role')
  WHERE to_regclass('public."PrivacyRequest"') IS NOT NULL \gexec
SELECT format('GRANT SELECT ON TABLE public."PrivacySettings", public."PrivacyExclusion" TO %I', :'app_role')
  WHERE to_regclass('public."PrivacyRequest"') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_privacy_purge"(text) TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_purge"(text)') IS NOT NULL \gexec
\else
SELECT format('REVOKE ALL ON TABLE public."PrivacyRequest" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."PrivacyRequest" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyRequest"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacyRequestApproval" FROM %I; GRANT SELECT, INSERT ON TABLE public."PrivacyRequestApproval" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyRequestApproval"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacyLog" FROM %I; GRANT SELECT, INSERT ON TABLE public."PrivacyLog" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyLog"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacySettings" FROM %I; GRANT SELECT, UPDATE ON TABLE public."PrivacySettings" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacySettings"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacyExclusion" FROM %I; GRANT SELECT, DELETE ON TABLE public."PrivacyExclusion" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyExclusion"') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_privacy_erase_member"(text, boolean) TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_erase_member"(text, boolean)') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_session_lock_active"(text) TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_session_lock_active"(text)') IS NOT NULL \gexec
SELECT format('REVOKE EXECUTE ON FUNCTION public."robrun_privacy_purge"(text) FROM %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_purge"(text)') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_privacy_purge_preview"(text, integer) TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_purge_preview"(text, integer)') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_privacy_key_status"() TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_key_status"()') IS NOT NULL \gexec
\endif
-- Phase 7 : opérations du clan. Droits EXPLICITES par table (jamais de DELETE sur les opérations, participations, publications, rappels
-- ni avis ; seule la liste des rôles ciblés peut perdre des lignes). Réapplique ce que la migration a déjà fixé, car l'octroi général
-- ci-dessus (et les privilèges par défaut) les a élargis. Le bot n'écrit une opération QUE pour `/wipe` (départ collectif) : garde-fou différé `robrun_bot_event_guard` (migration phase 12.4) qui refuse toute écriture du bot sur une opération sans ligne WipeDeparture.
SELECT format('REVOKE ALL ON TABLE public.%I FROM %I; GRANT %s ON TABLE public.%I TO %I', t.name, :'app_role', CASE WHEN :'role_kind' = 'bot' THEN t.bot ELSE t.app END, t.name, :'app_role')
  FROM (VALUES
    ('ClanEvent', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('ClanEventRole', 'SELECT, INSERT, DELETE', 'SELECT, INSERT, DELETE'),
    ('ClanEventParticipation', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('ClanEventDiscord', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('ClanEventReminder', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('ClanEventNotice', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('ClanEventSettings', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('WipeDeparture', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('WipeSettings', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 8 : sessions de jeu et Wipe (jamais de DELETE ; les déclencheurs bornent les mises à jour ; le bot ne fait que lire les sessions)
    ('GameSession', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('WipeRequest', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 8.1 : historique des ajouts et reprises (ajout seul : jamais d'UPDATE ni de DELETE pour les rôles applicatifs)
    ('FinancialCorrection', 'SELECT, INSERT', 'SELECT'),
    -- Phase 8.2 : file des notifications financières Discord (le bot en crée aussi : les commandes Discord écrivent les opérations)
    ('FinancialNotification', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('FinancialNotificationSettings', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 9 : centre d'automatisation (le site configure et teste ; le bot exécute et purge ses anciennes lignes)
    ('AutomationConfig', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('AutomationRun', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE, DELETE'),
    ('AutomationItemMark', 'SELECT, INSERT', 'SELECT, INSERT, DELETE'),
    ('TechnicalIncident', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE, DELETE'),
    ('ContributionGoal', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 10 : renseignements sur le jeu (cache partagé, mesures de fréquentation, serveurs vus, serveur du clan)
    ('IntelCache', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('IntelSample', 'SELECT, INSERT', 'SELECT, INSERT, DELETE'),
    ('IntelServer', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE, DELETE'),
    ('ClanServer', 'SELECT, INSERT, UPDATE', 'SELECT, UPDATE'),
    -- Phase 10.3 : dérogations de diffusion des automatisations (le site propose/confirme/révoque ; le bot lit seulement)
    ('AutomationWaiver', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 11 : rappels privés (le bot ne modifie jamais les réglages ; un refus est conservé : INSERT seul, jamais de DELETE)
    ('ReminderSettings', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('ReminderDelivery', 'SELECT, INSERT, UPDATE', 'SELECT, INSERT, UPDATE'),
    ('ReminderOptOut', 'SELECT, INSERT', 'SELECT, INSERT'),
    -- Phase 12 : encyclopédie (connaissances du jeu, aucune donnée de membre) ; historique et journal d'import en ajout seul ; le bot lit seulement
    ('KnowledgeEntry', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('KnowledgeSource', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    ('KnowledgeRelation', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    ('KnowledgeChunk', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    ('KnowledgeRevision', 'SELECT, INSERT', 'SELECT'),
    ('KnowledgeImportRun', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 12.4 : les commandes Discord de l'assistant lisent les réglages (activation, limites) et journalisent la question SANS identifiant de membre (INSERT seul) ; conversations, messages, préférences et avis restent interdits au bot
    ('AssistantSettings', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('AssistantQuestionLog', 'SELECT, INSERT, DELETE', 'INSERT'),
    -- Phase 13.3 : progression. Le journal d'expérience, les résultats de saison et les validations de défi sont en ajout seul (jamais d'UPDATE ni de DELETE) ; le bot lit seulement (et met à jour l'état d'envoi des notifications, ci-dessous)
    ('ProgressionSettings', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('XpRuleOverride', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    ('Season', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('SeasonResult', 'SELECT, INSERT', 'SELECT'),
    ('ProgressionProfile', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('XpEvent', 'SELECT, INSERT', 'SELECT'),
    ('TrophyAward', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('Challenge', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('ChallengeCompletion', 'SELECT, INSERT', 'SELECT'),
    ('CollectiveGoal', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('ProgressionNotice', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 13.5 : identité (le site écrit ; le bot lit seulement la couleur d'accent et la présentation pour les embeds)
    ('IdentityProfile', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('IdentityCosmeticOverride', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 13.4 : centre de commandement (le site écrit ; le bot LIT seulement le plan et ses objectifs, pour l'annonce et le bouton Briefing ; les autres tables, personnelles, lui sont fermées : voir plus bas)
    ('OperationPlan', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    ('OperationObjective', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    -- Le clic « Absent » (bot) retire le membre de la composition d'équipe : SELECT + DELETE seulement (jamais d'INSERT ni d'UPDATE : le bot ne compose rien)
    ('OperationRosterEntry', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT, DELETE'),
    -- Matériel PLANIFIÉ de l'opération (liste du responsable) : le bot le LIT pour le bouton Briefing et `/wipe infos`, sans jamais l'écrire
    ('OperationLoadoutItem', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    -- Rejeu sur installation existante : droits déjà fixés par leurs migrations, réaffirmés ici pour que le bot ne reçoive jamais l'octroi général (mémoire Discord de l'assistant : lecture seule ; catalogue des ressources : lecture seule)
    ('AssistantDiscordMemory', 'SELECT, INSERT, UPDATE, DELETE', 'SELECT'),
    ('GameAsset', 'SELECT, INSERT, UPDATE', 'SELECT'),
    -- Phase 13.7 : SMART AUTOMATION (jamais de DELETE ; le bot lit les réglages et n'écrit que les compteurs d'échecs : droits par colonne plus bas) et modèles d'atelier (site seulement)
    ('AutomationSmart', 'SELECT, INSERT, UPDATE', 'SELECT'),
    ('AutomationWorkshopTemplate', 'SELECT, INSERT, UPDATE, DELETE', '')
  ) AS t(name, app, bot)
  WHERE to_regclass(format('public.%I', t.name)) IS NOT NULL \gexec
\if :is_bot
-- Phase 13.3 : le bot ne met à jour QUE l'état d'envoi d'une notification de progression (colonnes précises).
SELECT format('GRANT UPDATE ("status", "attempts", "messageId", "sentAt", "failureReason", "failedAt") ON TABLE public."ProgressionNotice" TO %I', :'app_role')
  WHERE to_regclass('public."ProgressionNotice"') IS NOT NULL \gexec
-- Phase 13.5.1 : le bot ne lit QUE les colonnes d'apparence d'IdentityProfile (jamais la présentation, les préférences ni la version).
SELECT format('REVOKE ALL ON TABLE public."IdentityProfile" FROM %I; GRANT SELECT ("userId", "bannerKey", "frameKey", "accentKey") ON TABLE public."IdentityProfile" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."IdentityProfile"') IS NOT NULL \gexec
-- Phase 13.7 : le bot n'écrit QUE les compteurs d'échecs et l'arrêt automatique de SMART AUTOMATION (colonnes précises).
SELECT format('GRANT INSERT ("key", "consecutiveFailures", "autoStoppedAt", "autoStopReason", "updatedAt") ON TABLE public."AutomationSmart" TO %I; GRANT UPDATE ("consecutiveFailures", "autoStoppedAt", "autoStopReason", "updatedAt") ON TABLE public."AutomationSmart" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."AutomationSmart"') IS NOT NULL \gexec
\endif
-- Phase 12.1 : assistant ZOBIUM INTELLIGENCE. Conversations privées côté site ; le bot n'a AUCUN droit sur ces tables (son contexte reste en mémoire) ; réglages et journal : voir plus haut (phase 12.4).
SELECT format('REVOKE ALL ON TABLE public.%I FROM %I', t.name, :'app_role')
    || CASE WHEN :'role_kind' = 'bot' THEN '' ELSE format('; GRANT %s ON TABLE public.%I TO %I', t.app, t.name, :'app_role') END
  FROM (VALUES
    ('AssistantPreference', 'SELECT, INSERT, UPDATE'),
    ('AssistantConversation', 'SELECT, INSERT, UPDATE, DELETE'),
    ('AssistantMessage', 'SELECT, INSERT, UPDATE, DELETE'),
    ('AssistantFeedback', 'SELECT, INSERT, UPDATE, DELETE'),
    -- Phase 12.5 : ZOBIUM ACADEMY et ZOBIUM LIVE (le site seul écrit ; le bot n'a AUCUN droit ; jamais de DELETE du contenu ni du journal des changements)
    ('AcademyModule', 'SELECT, INSERT, UPDATE'),
    ('AcademyProgress', 'SELECT, INSERT, UPDATE, DELETE'),
    ('AcademyFavorite', 'SELECT, INSERT, DELETE'),
    ('AcademyContribution', 'SELECT, INSERT, UPDATE'),
    ('KnowledgeChange', 'SELECT, INSERT, UPDATE'),
    -- Phase 13.4.1 : tables personnelles du centre de commandement (disponibilités, équipement déclaré, escouades, missions, compositions, listes) : le bot n'a AUCUN droit
    ('OperationChecklistItem', 'SELECT, INSERT, UPDATE, DELETE'),
    ('OperationChecklistTick', 'SELECT, INSERT, UPDATE, DELETE'),
    ('OperationSquad', 'SELECT, INSERT, UPDATE, DELETE'),
    ('OperationDebrief', 'SELECT, INSERT, UPDATE, DELETE'),
    ('MemberPreference', 'SELECT, INSERT, UPDATE, DELETE'),
    ('MemberAvailability', 'SELECT, INSERT, UPDATE, DELETE'),
    ('MemberGear', 'SELECT, INSERT, UPDATE, DELETE'),
    ('Squad', 'SELECT, INSERT, UPDATE, DELETE'),
    ('SquadMember', 'SELECT, INSERT, UPDATE, DELETE'),
    ('Mission', 'SELECT, INSERT, UPDATE, DELETE'),
    ('MissionComment', 'SELECT, INSERT, UPDATE, DELETE'),
    ('CommandSettings', 'SELECT, INSERT, UPDATE, DELETE'),
    ('MissionHistory', 'SELECT, INSERT'),
    -- Rejeu sur installation existante : le bot n'a AUCUN droit (embeddings, réglages et usage LLM, sauvegardes : site seulement)
    ('KnowledgeEmbedding', 'SELECT, INSERT, UPDATE, DELETE'),
    ('LlmSettings', 'SELECT, INSERT, UPDATE'),
    ('LlmUsage', 'SELECT, INSERT, UPDATE'),
    ('BackupRecord', 'SELECT, INSERT, UPDATE')
  ) AS t(name, app)
  WHERE to_regclass(format('public.%I', t.name)) IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."_prisma_migrations" FROM %I', :'app_role')
  WHERE to_regclass('public."_prisma_migrations"') IS NOT NULL \gexec

\echo Rôle PostgreSQL restreint configuré : :app_role (base :dbname). Aucune donnée modifiée.
SQL
}

configure_role "$APP_ROLE" "$POSTGRES_APP_PASSWORD" app
if [ -n "${POSTGRES_BOT_PASSWORD:-}" ]; then
  configure_role "$BOT_ROLE" "$POSTGRES_BOT_PASSWORD" bot
else
  echo "POSTGRES_BOT_PASSWORD absent : pas de rôle dédié au bot (les purges RGPD ne pourront pas s'exécuter tant qu'il n'existe pas)."
fi

# Clé d'attestation des validations RGPD : copiée dans la base par l'opérateur (jamais par le site).
if [ -n "${PRIVACY_ATTEST_KEY:-}" ]; then
  PRIVACY_ATTEST_KEY="$PRIVACY_ATTEST_KEY" psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv attest_key PRIVACY_ATTEST_KEY
\o /dev/null
SELECT public."robrun_privacy_set_key"(:'attest_key') WHERE to_regprocedure('public."robrun_privacy_set_key"(text)') IS NOT NULL;
\o
\echo Cle d attestation RGPD : transmise a la base (si la fonction existe deja ; sinon elle sera posee par le service migrate).
SQL
else
  echo "PRIVACY_ATTEST_KEY absente : les validations d'effacement resteront impossibles tant qu'elle n'est pas fournie."
fi
