import { textOn } from '@robrun/core/src/settings/contrast';

/** Assombrit une couleur #rrggbb (survol des boutons). */
export function darken(hex: string, amount = 0.22): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (shift: number) =>
    Math.round(((n >> shift) & 255) * (1 - amount))
      .toString(16)
      .padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}

/** Variables CSS dérivées de la couleur principale (déjà validée en hexadécimal par le serveur). */
export function themeVars(primaryColor: string): Record<string, string> {
  return { '--color-crimson': primaryColor, '--color-crimson-deep': darken(primaryColor), '--on-accent': textOn(primaryColor) };
}
