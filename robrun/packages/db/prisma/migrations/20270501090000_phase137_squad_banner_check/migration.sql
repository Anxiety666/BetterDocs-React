-- Phase 13.7 : la bannière d'escouade ne peut être que NULL (défaut) ou une clé du catalogue fermé
-- (`SQUAD_BANNER_KEYS`, packages/core/src/command/squad-banners.ts). Toute nouvelle bannière = nouvelle migration.
-- Les valeurs hors catalogue éventuellement présentes sont remises à NULL (bannière par défaut) avant la contrainte.
UPDATE "Squad"
SET "bannerKey" = NULL
WHERE "bannerKey" IS NOT NULL
  AND "bannerKey" NOT IN (
    'escouade-braise', 'escouade-acier', 'escouade-sauge', 'escouade-azur',
    'escouade-ambre', 'escouade-orchidee', 'escouade-lagon', 'escouade-or-ancien'
  );

ALTER TABLE "Squad"
  ADD CONSTRAINT "Squad_bannerKey_catalogue" CHECK (
    "bannerKey" IS NULL OR "bannerKey" IN (
      'escouade-braise', 'escouade-acier', 'escouade-sauge', 'escouade-azur',
      'escouade-ambre', 'escouade-orchidee', 'escouade-lagon', 'escouade-or-ancien'
    )
  );
