import 'server-only';
import {
  getPublicSettings,
  getSiteSettings,
  brandFromSettings,
  DEFAULT_BRAND,
  DEFAULT_SETTINGS,
  type Brand,
  type PublicSettingsDto,
} from '@robrun/core';
import { getDeps } from './deps';

const FALLBACK: PublicSettingsDto = {
  displayName: DEFAULT_SETTINGS.displayName,
  primaryColor: DEFAULT_SETTINGS.primaryColor,
  hasLogo: false,
  logoVersion: 0,
};

/** Identité visuelle du site. Jamais bloquant : si la base est injoignable, les valeurs d'origine sont utilisées. */
export async function loadPublicSettings(): Promise<PublicSettingsDto> {
  try {
    return await getPublicSettings(getDeps().prisma);
  } catch {
    return FALLBACK;
  }
}

/** Marque (noms, pied de page…) : jamais bloquant, noms d'origine si la base est injoignable. */
export async function loadBrand(): Promise<Brand> {
  try {
    return brandFromSettings(await getSiteSettings(getDeps().prisma));
  } catch {
    return DEFAULT_BRAND;
  }
}
