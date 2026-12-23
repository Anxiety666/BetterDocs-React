-- Phase 13.7 : centre de notifications unifié (additif). Notifications du SITE, par membre : aucun envoi vers Discord ni Web Push ici.
-- Les producteurs n'écrivent jamais de montant, de solde ni de donnée financière (règle documentée dans le service).

CREATE TABLE "UserNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "href" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "groupKey" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationPrefs" (
    "userId" TEXT NOT NULL,
    "mutedCategories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "quietStart" TEXT,
    "quietEnd" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationPrefs_pkey" PRIMARY KEY ("userId")
);

CREATE UNIQUE INDEX "UserNotification_userId_dedupeKey_key" ON "UserNotification"("userId", "dedupeKey");
CREATE INDEX "UserNotification_userId_readAt_createdAt_idx" ON "UserNotification"("userId", "readAt", "createdAt" DESC);
CREATE INDEX "UserNotification_userId_groupKey_idx" ON "UserNotification"("userId", "groupKey");

ALTER TABLE "UserNotification" ADD CONSTRAINT "UserNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationPrefs" ADD CONSTRAINT "NotificationPrefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserNotification" ADD CONSTRAINT "UserNotification_shape" CHECK (
  "category" IN ('SYSTEM','EVENTS','PROGRESSION','REMINDERS','AUTOMATION','ANNOUNCEMENTS')
  AND "priority" IN ('LOW','NORMAL','HIGH')
  AND char_length("title") BETWEEN 1 AND 120
  AND char_length("body") <= 400
  AND ("href" IS NULL OR ("href" ~ '^/[A-Za-z0-9/_\-?=&%.]{0,200}$' AND "href" NOT LIKE '//%'))
  AND char_length("dedupeKey") BETWEEN 1 AND 120
  AND "count" >= 1
);
ALTER TABLE "NotificationPrefs" ADD CONSTRAINT "NotificationPrefs_shape" CHECK (
  ("quietStart" IS NULL OR "quietStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("quietEnd" IS NULL OR "quietEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("quietStart" IS NULL) = ("quietEnd" IS NULL)
  AND "mutedCategories" <@ ARRAY['SYSTEM','EVENTS','PROGRESSION','REMINDERS','AUTOMATION','ANNOUNCEMENTS']::TEXT[]
);

-- Droits EXPLICITES : le site lit, crée, met à jour (lu / regroupement) et supprime SES notifications ; le bot n'a aucun droit.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."UserNotification", public."NotificationPrefs" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."UserNotification" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."NotificationPrefs" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."UserNotification", public."NotificationPrefs" FROM robrun_bot;
  END IF;
END $$;
