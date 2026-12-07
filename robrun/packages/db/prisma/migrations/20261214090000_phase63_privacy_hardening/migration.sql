-- Phase 6.3 — Stabilisation RGPD (migration ADDITIVE : aucune donnée existante n'est modifiée ou supprimée).
--  * attestation HMAC des validations d'effacement et des confirmations de réglage : la base vérifie une signature produite par le site
--    avec une clé que le rôle applicatif ne peut pas lire (un accès SQL au rôle applicatif ne suffit plus à forger une validation) ;
--  * séparation des privilèges : l'exécution des purges est retirée au rôle du site (réservée à un rôle dédié du bot, créé par
--    `docker/postgres-init/01-app-role.sh`) ; le site ne garde que l'effacement gardé et la SIMULATION des purges ;
--  * `RolePermission.grantedById` est pseudonymisé à l'effacement ; la note de résolution d'une demande est effacée ;
--  * purge du journal d'audit par LISTE BLANCHE de catégories (permissions, finances, RGPD : jamais purgés) ;
--  * simulation en lecture seule de chaque purge (`robrun_privacy_purge_preview`).

-- 1. Colonnes et table de clé.
ALTER TABLE "PrivacyRequestApproval" ADD COLUMN "attestation" TEXT;
ALTER TABLE "PrivacySettings" ADD COLUMN "confirmAttestation" TEXT;

CREATE TABLE "PrivacyKey" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PrivacyKey_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "PrivacyKey" ADD CONSTRAINT "PrivacyKey_single" CHECK ("id" = 'key');
ALTER TABLE "PrivacyKey" ADD CONSTRAINT "PrivacyKey_length" CHECK (char_length("secret") >= 32 AND octet_length("secret") <= 64);
REVOKE ALL ON TABLE "PrivacyKey" FROM PUBLIC;

-- Le rôle dédié lit la clé ; aucun autre rôle (surtout pas les rôles applicatifs) n'y a accès.
GRANT SELECT, INSERT, UPDATE ON TABLE "PrivacyKey" TO robrun_privacy;
GRANT SELECT ON TABLE "RolePermission" TO robrun_privacy;
GRANT UPDATE ("grantedById") ON TABLE "RolePermission" TO robrun_privacy;
GRANT CREATE ON SCHEMA public TO robrun_privacy;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['robrun_app', 'robrun_bot'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "PrivacyKey" FROM %I', r);
    END IF;
  END LOOP;
END $$;

-- 2. HMAC-SHA256 calculé avec la clé stockée (HMAC standard construit sur sha256 natif : aucune extension requise).
CREATE FUNCTION "robrun_privacy_hmac"(p_msg text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  k bytea;
  ik bytea := ''::bytea;
  ok bytea := ''::bytea;
  i integer;
  b integer;
BEGIN
  SELECT convert_to(pk."secret", 'UTF8') INTO k FROM public."PrivacyKey" pk WHERE pk."id" = 'key';
  IF k IS NULL THEN RETURN NULL; END IF;
  k := k || decode(repeat('00', 64 - length(k)), 'hex');
  FOR i IN 0..63 LOOP
    b := get_byte(k, i);
    ik := ik || set_byte('\x00'::bytea, 0, b # 54);
    ok := ok || set_byte('\x00'::bytea, 0, b # 92);
  END LOOP;
  RETURN encode(sha256(ok || sha256(ik || convert_to(p_msg, 'UTF8'))), 'hex');
END;
$$;

-- Provisionnement de la clé par l'OPÉRATEUR (propriétaire de la base, via le script d'initialisation) : jamais par le site.
CREATE FUNCTION "robrun_privacy_set_key"(p_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_key IS NULL OR char_length(p_key) < 32 OR octet_length(p_key) > 64 THEN
    RAISE EXCEPTION 'La clé d''attestation doit comporter de 32 à 64 caractères' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public."PrivacyKey" ("id", "secret") VALUES ('key', p_key)
  ON CONFLICT ("id") DO UPDATE SET "secret" = EXCLUDED."secret", "updatedAt" = now();
END;
$$;

CREATE FUNCTION "robrun_privacy_key_status"() RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM public."PrivacyKey" WHERE "id" = 'key') $$;

-- 3. Validation d'un effacement : demande ouverte, validateur différent du demandeur et membre connu, SIGNATURE valide.
CREATE OR REPLACE FUNCTION robrun_privacy_approval_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r public."PrivacyRequest"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public."PrivacyRequest" WHERE "id" = NEW."requestId";
  IF NOT FOUND OR r."type" <> 'ERASURE' OR r."status" NOT IN ('RECEIVED', 'IN_PROGRESS', 'APPROVED') THEN
    RAISE EXCEPTION 'Validation impossible : demande d''effacement introuvable ou close' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."approverDiscordId" = r."subjectDiscordId" THEN
    RAISE EXCEPTION 'Un demandeur ne peut pas valider sa propre demande' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."User" u WHERE u."discordId" = NEW."approverDiscordId" AND u."inGuild") THEN
    RAISE EXCEPTION 'Le validateur doit être un membre connu du serveur' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."attestation" IS NULL
     OR NEW."attestation" IS DISTINCT FROM public.robrun_privacy_hmac(
          'approve' || E'\n' || NEW."requestId" || E'\n' || NEW."approverDiscordId" || E'\n' || coalesce(NEW."justification", '')) THEN
    RAISE EXCEPTION 'Attestation de validation invalide ou clé non configurée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW."at" := now();
  RETURN NEW;
END;
$$;

-- 4. Réglages : activer une purge ou raccourcir une durée = proposition d'un administrateur + confirmation SIGNÉE d'un autre.
CREATE OR REPLACE FUNCTION robrun_privacy_settings_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_canon text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Les réglages de conservation ne sont pas supprimables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (NEW."purgeIpEnabled" AND NOT OLD."purgeIpEnabled") OR (NEW."purgeAuthEnabled" AND NOT OLD."purgeAuthEnabled")
     OR (NEW."purgeAuditEnabled" AND NOT OLD."purgeAuditEnabled") OR (NEW."purgeAnnouncementsEnabled" AND NOT OLD."purgeAnnouncementsEnabled")
     OR (NEW."anonymizeFormerEnabled" AND NOT OLD."anonymizeFormerEnabled")
     OR NEW."ipRetentionDays" < OLD."ipRetentionDays" OR NEW."authRetentionDays" < OLD."authRetentionDays"
     OR NEW."auditRetentionDays" < OLD."auditRetentionDays" OR NEW."announcementRetentionDays" < OLD."announcementRetentionDays"
     OR NEW."formerMemberRetentionDays" < OLD."formerMemberRetentionDays" OR NEW."coolingOffDays" < OLD."coolingOffDays" THEN
    IF OLD."pendingChange" IS NULL OR OLD."pendingBy" IS NULL OR NEW."updatedBy" IS NULL OR NEW."updatedBy" = OLD."pendingBy"
       OR NEW."pendingChange" IS NOT NULL THEN
      RAISE EXCEPTION 'Activer une purge ou raccourcir une durée exige la confirmation d''un second administrateur' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (SELECT count(*) FROM public."User" u WHERE u."discordId" IN (OLD."pendingBy", NEW."updatedBy")) < 2 THEN
      RAISE EXCEPTION 'Proposant et confirmateur doivent être des membres connus' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT (OLD."pendingChange" @> jsonb_strip_nulls(jsonb_build_object(
      'purgeIpEnabled', CASE WHEN NEW."purgeIpEnabled" IS DISTINCT FROM OLD."purgeIpEnabled" THEN to_jsonb(NEW."purgeIpEnabled") END,
      'purgeAuthEnabled', CASE WHEN NEW."purgeAuthEnabled" IS DISTINCT FROM OLD."purgeAuthEnabled" THEN to_jsonb(NEW."purgeAuthEnabled") END,
      'purgeAuditEnabled', CASE WHEN NEW."purgeAuditEnabled" IS DISTINCT FROM OLD."purgeAuditEnabled" THEN to_jsonb(NEW."purgeAuditEnabled") END,
      'purgeAnnouncementsEnabled', CASE WHEN NEW."purgeAnnouncementsEnabled" IS DISTINCT FROM OLD."purgeAnnouncementsEnabled" THEN to_jsonb(NEW."purgeAnnouncementsEnabled") END,
      'anonymizeFormerEnabled', CASE WHEN NEW."anonymizeFormerEnabled" IS DISTINCT FROM OLD."anonymizeFormerEnabled" THEN to_jsonb(NEW."anonymizeFormerEnabled") END,
      'ipRetentionDays', CASE WHEN NEW."ipRetentionDays" IS DISTINCT FROM OLD."ipRetentionDays" THEN to_jsonb(NEW."ipRetentionDays") END,
      'authRetentionDays', CASE WHEN NEW."authRetentionDays" IS DISTINCT FROM OLD."authRetentionDays" THEN to_jsonb(NEW."authRetentionDays") END,
      'auditRetentionDays', CASE WHEN NEW."auditRetentionDays" IS DISTINCT FROM OLD."auditRetentionDays" THEN to_jsonb(NEW."auditRetentionDays") END,
      'announcementRetentionDays', CASE WHEN NEW."announcementRetentionDays" IS DISTINCT FROM OLD."announcementRetentionDays" THEN to_jsonb(NEW."announcementRetentionDays") END,
      'formerMemberRetentionDays', CASE WHEN NEW."formerMemberRetentionDays" IS DISTINCT FROM OLD."formerMemberRetentionDays" THEN to_jsonb(NEW."formerMemberRetentionDays") END,
      'coolingOffDays', CASE WHEN NEW."coolingOffDays" IS DISTINCT FROM OLD."coolingOffDays" THEN to_jsonb(NEW."coolingOffDays") END))) THEN
      RAISE EXCEPTION 'La confirmation ne correspond pas à la proposition' USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT string_agg(e.key || '=' || e.value, ';' ORDER BY e.key COLLATE "C") INTO v_canon FROM jsonb_each_text(OLD."pendingChange") e;
    IF NEW."confirmAttestation" IS NULL
       OR NEW."confirmAttestation" IS DISTINCT FROM public.robrun_privacy_hmac(
            'settings' || E'\n' || OLD."pendingBy" || E'\n' || NEW."updatedBy" || E'\n' || coalesce(v_canon, '')) THEN
      RAISE EXCEPTION 'Attestation de confirmation invalide ou clé non configurée' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  NEW."confirmAttestation" := NULL;
  RETURN NEW;
END;
$$;

-- 5. Journal d'audit : catégories PURGEABLES (liste blanche). Permissions, finances et RGPD ne sont JAMAIS purgés automatiquement.
CREATE FUNCTION "robrun_privacy_audit_purgeable"(p_category text, p_action text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT p_category = 'SYNC'
       OR (p_category = 'SYSTEM' AND p_action ~ '^(announcement|discord_command|profile|settings|member|reconcile|roles)[._]') $$;

-- 6. Anonymisation : ajoute `RolePermission.grantedById` et la note de résolution des demandes (reprend la version de la phase 6.2).
DROP FUNCTION "robrun_privacy_anonymize"(text, boolean);
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_user public."User"%ROWTYPE;
  v_pseudo text := 'anon_' || replace(gen_random_uuid()::text, '-', '');
  v_label text;
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
  v_names text[] := ARRAY[]::text[];
  v_re text := NULL;
  v_nm text;
  v_uname text := NULL;
  v_has_member boolean;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  v_label := 'Ancien membre #' || substr(v_pseudo, 6, 4);
  SELECT * INTO v_user FROM public."User" WHERE "discordId" = p_subject;
  IF FOUND THEN
    v_uname := v_user."username";
    FOREACH v_nm IN ARRAY ARRAY[v_user."username", v_user."globalName", v_user."robPseudo"] LOOP
      IF v_nm IS NOT NULL AND char_length(btrim(v_nm)) >= 4 THEN
        v_names := v_names || regexp_replace(btrim(v_nm), '([^[:alnum:]_ ])', '\\\1', 'g');
      END IF;
    END LOOP;
    IF p_scrub AND cardinality(v_names) > 0 THEN
      v_re := array_to_string(v_names, '|');
    END IF;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public."Contribution" WHERE "memberDiscordId" = p_subject) INTO v_has_member;
  IF v_has_member THEN
    INSERT INTO public."User" ("id", "discordId", "username", "inGuild", "roleIds", "updatedAt")
    VALUES (v_pseudo, v_pseudo, v_label, false, ARRAY[]::text[], now());
  END IF;

  UPDATE public."Contribution" SET
    "memberDiscordId" = CASE WHEN "memberDiscordId" = p_subject THEN v_pseudo ELSE "memberDiscordId" END,
    "recordedByDiscordId" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_pseudo ELSE "recordedByDiscordId" END,
    "recordedByName" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_label ELSE "recordedByName" END,
    "lastModifiedBy" = CASE WHEN "lastModifiedBy" IS NOT NULL AND ("lastModifiedBy" = p_subject OR "lastModifiedBy" = v_uname
        OR EXISTS (SELECT 1 FROM public."ContributionRevision" r WHERE r."contributionId" = public."Contribution"."id"
                   AND r."version" = public."Contribution"."version" AND r."byDiscordId" = p_subject)) THEN v_label ELSE "lastModifiedBy" END,
    "comment" = CASE WHEN "memberDiscordId" = p_subject OR "recordedByDiscordId" = p_subject THEN NULL ELSE "comment" END
  WHERE "memberDiscordId" = p_subject OR "recordedByDiscordId" = p_subject OR "lastModifiedBy" = p_subject
     OR ("lastModifiedBy" IS NOT NULL AND "lastModifiedBy" = v_uname)
     OR EXISTS (SELECT 1 FROM public."ContributionRevision" r WHERE r."contributionId" = public."Contribution"."id"
                AND r."version" = public."Contribution"."version" AND r."byDiscordId" = p_subject);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('Contribution', v_n);

  UPDATE public."ContributionRevision" SET
    "byDiscordId" = CASE WHEN "byDiscordId" = p_subject THEN v_pseudo ELSE "byDiscordId" END,
    "byName" = CASE WHEN "byDiscordId" = p_subject THEN v_label ELSE "byName" END,
    "previousComment" = NULL, "newComment" = NULL, "reason" = '[motif effacé]'
  WHERE "byDiscordId" = p_subject
     OR "contributionId" IN (SELECT c."id" FROM public."Contribution" c WHERE c."memberDiscordId" = v_pseudo OR c."recordedByDiscordId" = v_pseudo);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('ContributionRevision', v_n);

  UPDATE public."TreasuryEntry" SET
    "recordedByDiscordId" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_pseudo ELSE "recordedByDiscordId" END,
    "recordedByName" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_label ELSE "recordedByName" END,
    "lastModifiedBy" = CASE WHEN "lastModifiedBy" IS NOT NULL AND ("lastModifiedBy" = p_subject OR "lastModifiedBy" = v_uname
        OR EXISTS (SELECT 1 FROM public."TreasuryEntryRevision" r WHERE r."entryId" = public."TreasuryEntry"."id"
                   AND r."version" = public."TreasuryEntry"."version" AND r."byDiscordId" = p_subject)) THEN v_label ELSE "lastModifiedBy" END,
    "comment" = CASE WHEN "recordedByDiscordId" = p_subject AND "comment" IS NOT NULL THEN '[effacé]' ELSE "comment" END
  WHERE "recordedByDiscordId" = p_subject OR "lastModifiedBy" = p_subject
     OR ("lastModifiedBy" IS NOT NULL AND "lastModifiedBy" = v_uname)
     OR EXISTS (SELECT 1 FROM public."TreasuryEntryRevision" r WHERE r."entryId" = public."TreasuryEntry"."id"
                AND r."version" = public."TreasuryEntry"."version" AND r."byDiscordId" = p_subject);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryEntry', v_n);

  UPDATE public."TreasuryEntryRevision" SET
    "byDiscordId" = CASE WHEN "byDiscordId" = p_subject THEN v_pseudo ELSE "byDiscordId" END,
    "byName" = CASE WHEN "byDiscordId" = p_subject THEN v_label ELSE "byName" END,
    "previousComment" = NULL, "newComment" = NULL, "reason" = '[motif effacé]'
  WHERE "byDiscordId" = p_subject OR "entryId" IN (SELECT e."id" FROM public."TreasuryEntry" e WHERE e."recordedByDiscordId" = v_pseudo);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryEntryRevision', v_n);

  UPDATE public."TreasuryInitialization" SET
    "createdByDiscordId" = v_pseudo, "createdByName" = v_label, "note" = '[effacé]'
  WHERE "createdByDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryInitialization', v_n);

  UPDATE public."TreasuryReconciliation" SET
    "createdByDiscordId" = v_pseudo, "createdByName" = v_label, "note" = NULL
  WHERE "createdByDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryReconciliation', v_n);

  UPDATE public."TreasuryCategory" SET
    "createdBy" = CASE WHEN "createdBy" = p_subject OR "createdBy" = v_uname THEN v_pseudo ELSE "createdBy" END,
    "updatedBy" = CASE WHEN "updatedBy" = p_subject OR "updatedBy" = v_uname THEN v_pseudo ELSE "updatedBy" END
  WHERE "createdBy" = p_subject OR "updatedBy" = p_subject OR ("createdBy" IS NOT NULL AND "createdBy" = v_uname)
     OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryCategory', v_n);

  IF v_re IS NOT NULL THEN
    UPDATE public."Contribution" SET "comment" = public.robrun_privacy_scrub("comment", v_re) WHERE "comment" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.Contribution', v_n);
    UPDATE public."ContributionRevision" SET "previousComment" = public.robrun_privacy_scrub("previousComment", v_re),
      "newComment" = public.robrun_privacy_scrub("newComment", v_re), "reason" = public.robrun_privacy_scrub("reason", v_re)
      WHERE "previousComment" ~* v_re OR "newComment" ~* v_re OR "reason" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.ContributionRevision', v_n);
    UPDATE public."TreasuryEntry" SET "comment" = public.robrun_privacy_scrub("comment", v_re) WHERE "comment" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.TreasuryEntry', v_n);
    UPDATE public."TreasuryEntryRevision" SET "previousComment" = public.robrun_privacy_scrub("previousComment", v_re),
      "newComment" = public.robrun_privacy_scrub("newComment", v_re), "reason" = public.robrun_privacy_scrub("reason", v_re)
      WHERE "previousComment" ~* v_re OR "newComment" ~* v_re OR "reason" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.TreasuryEntryRevision', v_n);
    UPDATE public."TreasuryInitialization" SET "note" = public.robrun_privacy_scrub("note", v_re) WHERE "note" ~* v_re;
    UPDATE public."TreasuryReconciliation" SET "note" = public.robrun_privacy_scrub("note", v_re) WHERE "note" ~* v_re;
  END IF;

  WITH changed AS (
    UPDATE public."Announcement" SET
      "createdById" = CASE WHEN "createdById" = p_subject THEN v_pseudo ELSE "createdById" END,
      "createdBy" = CASE WHEN "createdById" = p_subject THEN v_label ELSE "createdBy" END,
      "updatedBy" = CASE WHEN "createdById" = p_subject OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname) THEN v_label ELSE "updatedBy" END,
      "title" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("title", v_re) ELSE "title" END,
      "content" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("content", v_re) ELSE "content" END,
      "version" = "version" + 1
    WHERE "createdById" = p_subject OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname)
       OR (v_re IS NOT NULL AND ("title" ~* v_re OR "content" ~* v_re))
    RETURNING "id", "version"
  )
  UPDATE public."AnnouncementDiscord" d SET
    "desiredVersion" = c."version", "status" = 'PENDING', "attempts" = 0, "lastError" = NULL,
    "nextAttemptAt" = to_timestamp(0), "lockedUntil" = NULL
  FROM changed c
  WHERE d."announcementId" = c."id" AND d."messageId" IS NOT NULL AND d."status" <> 'DELETED' AND NOT d."deleteRequested";
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('AnnouncementDiscord.requeued', v_n);

  UPDATE public."AnnouncementDiscord" SET "requestedBy" = v_pseudo WHERE "requestedBy" = p_subject OR "requestedBy" = v_uname;
  UPDATE public."SiteSettings" SET "updatedBy" = v_label WHERE v_uname IS NOT NULL AND "updatedBy" = v_uname;
  UPDATE public."AnnouncementDiscordSettings" SET "updatedBy" = v_label WHERE v_uname IS NOT NULL AND "updatedBy" = v_uname;
  UPDATE public."DiscordCommandSetting" SET "updatedBy" = v_pseudo WHERE "updatedBy" = p_subject;
  UPDATE public."PermissionTemplate" SET "updatedBy" = v_pseudo WHERE "updatedBy" = p_subject;
  UPDATE public."RolePermission" SET "grantedById" = v_pseudo WHERE "grantedById" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('RolePermission', v_n);

  UPDATE public."AuditLog" SET
    "actorDiscordId" = CASE WHEN "actorDiscordId" = p_subject THEN v_pseudo ELSE "actorDiscordId" END,
    "actorName" = CASE WHEN "actorDiscordId" = p_subject THEN v_label ELSE "actorName" END,
    "targetId" = CASE WHEN "targetId" = p_subject THEN v_pseudo ELSE "targetId" END,
    "ip" = CASE WHEN "actorDiscordId" = p_subject THEN NULL ELSE "ip" END
  WHERE "actorDiscordId" = p_subject OR "targetId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('AuditLog', v_n);

  UPDATE public."PrivacyRequest" SET "subjectDiscordId" = v_pseudo, "message" = NULL, "resolutionNote" = NULL WHERE "subjectDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('PrivacyRequest', v_n);
  UPDATE public."PrivacyRequest" SET "handledBy" = v_pseudo WHERE "handledBy" = p_subject;
  UPDATE public."PrivacyRequestApproval" SET "approverDiscordId" = v_pseudo WHERE "approverDiscordId" = p_subject;
  UPDATE public."PrivacyLog" SET "actor" = v_pseudo WHERE "actor" = p_subject;

  DELETE FROM public."DiscordPendingAction" WHERE "actorDiscordId" = p_subject OR "targetDiscordId" = p_subject;
  DELETE FROM public."DiscordTreasuryPending" WHERE "actorDiscordId" = p_subject;
  DELETE FROM public."RateLimitBucket" WHERE "key" LIKE '%' || p_subject || '%';
  IF v_user."id" IS NOT NULL THEN
    DELETE FROM public."Session" WHERE "userId" = v_user."id";
    DELETE FROM public."User" WHERE "discordId" = p_subject;
  END IF;
  RETURN jsonb_build_object('pseudonym', v_pseudo, 'counts', v_counts);
END;
$$;

-- 7. Purges : audit par liste blanche ; un seul rôle (celui du bot) peut les exécuter.
DROP FUNCTION "robrun_privacy_purge"(text);
CREATE FUNCTION "robrun_privacy_purge"(p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s public."PrivacySettings"%ROWTYPE;
  v_n bigint := 0;
  v_subject text;
BEGIN
  SELECT * INTO s FROM public."PrivacySettings" WHERE "id" = 'privacy';
  IF NOT FOUND THEN RETURN jsonb_build_object('skipped', 'no_settings'); END IF;
  IF p_kind = 'ip' THEN
    IF NOT s."purgeIpEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    UPDATE public."AuditLog" SET "ip" = NULL WHERE "ip" IS NOT NULL AND "createdAt" < now() - make_interval(days => s."ipRetentionDays");
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'auth' THEN
    IF NOT s."purgeAuthEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    DELETE FROM public."AuditLog" WHERE "category" = 'AUTH' AND "createdAt" < now() - make_interval(days => s."authRetentionDays");
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'audit' THEN
    IF NOT s."purgeAuditEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    DELETE FROM public."AuditLog" WHERE public.robrun_privacy_audit_purgeable("category", "action")
      AND "createdAt" < now() - make_interval(days => s."auditRetentionDays");
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'announcements' THEN
    IF NOT s."purgeAnnouncementsEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    DELETE FROM public."Announcement" a WHERE a."archivedAt" IS NOT NULL
      AND a."archivedAt" < now() - make_interval(days => s."announcementRetentionDays")
      AND NOT EXISTS (SELECT 1 FROM public."AnnouncementDiscord" d WHERE d."announcementId" = a."id" AND d."messageId" IS NOT NULL AND d."status" <> 'DELETED');
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'former_members' THEN
    IF NOT s."anonymizeFormerEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    FOR v_subject IN
      SELECT u."discordId" FROM public."User" u
      WHERE NOT u."inGuild" AND u."discordId" ~ '^[0-9]{17,20}$'
        AND coalesce(u."leftGuildAt", u."rolesVerifiedAt", u."updatedAt") < now() - make_interval(days => s."formerMemberRetentionDays")
      ORDER BY u."discordId" LIMIT 100
    LOOP
      PERFORM public.robrun_privacy_anonymize(v_subject, false);
      v_n := v_n + 1;
    END LOOP;
  ELSE
    RAISE EXCEPTION 'Type de purge inconnu' USING ERRCODE = '22023';
  END IF;
  IF v_n > 0 THEN
    INSERT INTO public."PrivacyLog" ("id", "kind", "details")
    VALUES (replace(gen_random_uuid()::text, '-', ''), 'purge.' || p_kind, jsonb_build_object('count', v_n));
  END IF;
  RETURN jsonb_build_object('kind', p_kind, 'count', v_n);
END;
$$;

-- 8. SIMULATION (lecture seule, sans modifier la moindre donnée) : combien d'éléments une purge concernerait, avec la durée
--    enregistrée ou celle d'une proposition (`p_days`). Indépendante de l'activation.
CREATE FUNCTION "robrun_privacy_purge_preview"(p_kind text, p_days integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s public."PrivacySettings"%ROWTYPE;
  v_days integer;
  v_n bigint := 0;
BEGIN
  SELECT * INTO s FROM public."PrivacySettings" WHERE "id" = 'privacy';
  IF NOT FOUND THEN RETURN jsonb_build_object('kind', p_kind, 'count', 0, 'days', NULL); END IF;
  IF p_kind = 'ip' THEN
    v_days := coalesce(p_days, s."ipRetentionDays");
    SELECT count(*) INTO v_n FROM public."AuditLog" WHERE "ip" IS NOT NULL AND "createdAt" < now() - make_interval(days => v_days);
  ELSIF p_kind = 'auth' THEN
    v_days := coalesce(p_days, s."authRetentionDays");
    SELECT count(*) INTO v_n FROM public."AuditLog" WHERE "category" = 'AUTH' AND "createdAt" < now() - make_interval(days => v_days);
  ELSIF p_kind = 'audit' THEN
    v_days := coalesce(p_days, s."auditRetentionDays");
    SELECT count(*) INTO v_n FROM public."AuditLog" WHERE public.robrun_privacy_audit_purgeable("category", "action")
      AND "createdAt" < now() - make_interval(days => v_days);
  ELSIF p_kind = 'announcements' THEN
    v_days := coalesce(p_days, s."announcementRetentionDays");
    SELECT count(*) INTO v_n FROM public."Announcement" a WHERE a."archivedAt" IS NOT NULL
      AND a."archivedAt" < now() - make_interval(days => v_days)
      AND NOT EXISTS (SELECT 1 FROM public."AnnouncementDiscord" d WHERE d."announcementId" = a."id" AND d."messageId" IS NOT NULL AND d."status" <> 'DELETED');
  ELSIF p_kind = 'former_members' THEN
    v_days := coalesce(p_days, s."formerMemberRetentionDays");
    SELECT count(*) INTO v_n FROM public."User" u
      WHERE NOT u."inGuild" AND u."discordId" ~ '^[0-9]{17,20}$'
        AND coalesce(u."leftGuildAt", u."rolesVerifiedAt", u."updatedAt") < now() - make_interval(days => v_days);
  ELSE
    RAISE EXCEPTION 'Type de purge inconnu' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('kind', p_kind, 'count', v_n, 'days', v_days);
END;
$$;

-- 9. Propriétaire dédié et droits d'exécution.
ALTER FUNCTION "robrun_privacy_hmac"(text) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_set_key"(text) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_key_status"() OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_audit_purgeable"(text, text) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_purge"(text) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_purge_preview"(text, integer) OWNER TO robrun_privacy;
ALTER FUNCTION robrun_privacy_approval_guard() OWNER TO robrun_privacy;
ALTER FUNCTION robrun_privacy_settings_guard() OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;

REVOKE ALL ON FUNCTION "robrun_privacy_hmac"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_set_key"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_key_status"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_purge"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_purge_preview"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION robrun_privacy_approval_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION robrun_privacy_settings_guard() FROM PUBLIC;

-- 10. Rôles applicatifs déjà présents (sinon `01-app-role.sh` applique les mêmes droits) :
--     site (`robrun_app`) : effacement gardé + simulation + état de la clé ; AUCUNE exécution de purge.
--     bot (`robrun_bot`, facultatif) : exécution des purges uniquement.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE EXECUTE ON FUNCTION "robrun_privacy_purge"(text) FROM robrun_app;
    GRANT EXECUTE ON FUNCTION "robrun_privacy_purge_preview"(text, integer) TO robrun_app;
    GRANT EXECUTE ON FUNCTION "robrun_privacy_key_status"() TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    GRANT EXECUTE ON FUNCTION "robrun_privacy_purge"(text) TO robrun_bot;
    -- Le bot n'écrit jamais dans les tables RGPD, même si des privilèges par défaut (ALTER DEFAULT PRIVILEGES
    -- du script d'initialisation, exécuté avant les migrations) lui ont donné DML sur les tables créées ici.
    REVOKE ALL ON "PrivacyRequest", "PrivacyRequestApproval", "PrivacyLog", "PrivacySettings", "PrivacyExclusion" FROM robrun_bot;
    GRANT SELECT ON "PrivacySettings", "PrivacyExclusion" TO robrun_bot;
    REVOKE ALL ON "PrivacyKey" FROM robrun_bot;
  END IF;
  -- L'opérateur (celui qui applique les migrations) peut provisionner la clé d'attestation.
  EXECUTE format('GRANT EXECUTE ON FUNCTION "robrun_privacy_set_key"(text) TO %I', current_user);
END $$;
