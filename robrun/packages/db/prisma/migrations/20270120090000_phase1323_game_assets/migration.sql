-- Phase 13.2.3 : catalogue central des ressources graphiques du jeu (migration additive, aucune donnée existante modifiée).
CREATE TABLE "GameAsset" (
  "id"            TEXT NOT NULL,
  "slug"          TEXT NOT NULL,
  "source"        TEXT NOT NULL DEFAULT 'metaforge',
  "externalId"    TEXT,
  "nameEn"        TEXT NOT NULL,
  "nameFr"        TEXT,
  "translations"  JSONB NOT NULL DEFAULT '{}',
  "category"      TEXT NOT NULL,
  "itemType"      TEXT,
  "variantFamily" TEXT,
  "variantRank"   INTEGER,
  "tier"          INTEGER,
  "imagePath"     TEXT,
  "imageSha256"   TEXT,
  "images"        JSONB NOT NULL DEFAULT '[]',
  "model3dPath"   TEXT,
  "sourceUrl"     TEXT,
  "license"       TEXT,
  "licenseStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  "imageStatus"   TEXT NOT NULL DEFAULT 'MISSING',
  "availability"  TEXT NOT NULL DEFAULT 'AVAILABLE',
  "gameVersion"   TEXT,
  "verifiedAt"    TIMESTAMPTZ(3),
  "lockedFields"  TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "note"          TEXT,
  "createdAt"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "GameAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameAsset_status_check" CHECK (
    "imageStatus" IN ('MISSING','PROPOSED','VALIDATED','REJECTED')
    AND "licenseStatus" IN ('UNVERIFIED','VERIFIED','REFUSED')
    AND "availability" IN ('AVAILABLE','SOURCE_UNAVAILABLE','OBSOLETE')
  ),
  -- Une image ne peut être validée qu'avec une licence vérifiée, un fichier local et son empreinte.
  CONSTRAINT "GameAsset_validated_requires_rights" CHECK (
    "imageStatus" <> 'VALIDATED'
    OR ("licenseStatus" = 'VERIFIED' AND "imagePath" IS NOT NULL AND "imageSha256" IS NOT NULL AND "license" IS NOT NULL)
  ),
  CONSTRAINT "GameAsset_imagePath_local" CHECK ("imagePath" IS NULL OR "imagePath" ~ '^/game-assets/[a-z0-9][a-z0-9._/-]{0,160}\.(webp|avif|png)$')
);
CREATE UNIQUE INDEX "GameAsset_slug_key" ON "GameAsset" ("slug");
CREATE INDEX "GameAsset_category_idx" ON "GameAsset" ("category");
CREATE INDEX "GameAsset_imageStatus_idx" ON "GameAsset" ("imageStatus");
CREATE INDEX "GameAsset_variantFamily_idx" ON "GameAsset" ("variantFamily");

-- Droits EXPLICITES : le site lit/écrit (jamais de DELETE) ; le bot lit seulement (vignettes des embeds, uniquement si l'image est validée).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."GameAsset" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."GameAsset" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."GameAsset" FROM robrun_bot;
    GRANT SELECT ON TABLE public."GameAsset" TO robrun_bot;
  END IF;
END
$$;
