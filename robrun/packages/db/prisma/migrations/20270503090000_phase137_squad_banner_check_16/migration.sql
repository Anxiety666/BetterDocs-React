-- Phase 13.7 : le catalogue fermé des bannières d'escouade passe de 8 à 16 clés (`SQUAD_BANNER_KEYS`, packages/core/src/command/squad-banners.ts).
-- La contrainte de la migration 20270501090000 (immuable) est remplacée ; aucune donnée n'est modifiée (les 8 anciennes clés restent valides).
ALTER TABLE "Squad" DROP CONSTRAINT "Squad_bannerKey_catalogue";
ALTER TABLE "Squad"
  ADD CONSTRAINT "Squad_bannerKey_catalogue" CHECK (
    "bannerKey" IS NULL OR "bannerKey" IN (
      'escouade-braise', 'escouade-acier', 'escouade-sauge', 'escouade-azur',
      'escouade-ambre', 'escouade-orchidee', 'escouade-lagon', 'escouade-or-ancien',
      'banniere-aigle', 'banniere-ancre', 'banniere-boussole', 'banniere-eclair',
      'banniere-faucille', 'banniere-loup', 'banniere-serpent', 'banniere-tour'
    )
  );
