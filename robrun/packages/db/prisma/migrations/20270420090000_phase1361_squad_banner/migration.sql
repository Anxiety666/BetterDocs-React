-- Phase 13.6.1 : bannière d'escouade (cosmétique). Colonne facultative, additive : aucune donnée existante n'est touchée,
-- aucun droit n'est modifié (le rôle applicatif a déjà les droits de table sur "Squad" ; le bot n'y a aucun accès).
ALTER TABLE "Squad" ADD COLUMN "bannerKey" TEXT;
