import { contrastRatio, textOn } from '@robrun/core/src/settings/contrast';

/** Assombrit une couleur #rrggbb (survol des boutons). */
export function darken(hex: string, amount = 0.22): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (shift: number) =>
    Math.round(((n >> shift) & 255) * (1 - amount))
      .toString(16)
      .padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}

/** Éclaircit une couleur vers le blanc (0..1). */
function lighten(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (shift: number) => {
    const c = (n >> shift) & 255;
    return Math.round(c + (255 - c) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(16)}${f(8)}${f(0)}`;
}

const SURFACE = '#121214';

/** Version de la couleur principale utilisable comme TEXTE sur les surfaces sombres (contraste ≥ 4,5 : 1). */
export function signalColor(primaryColor: string): string {
  for (let a = 0; a <= 1; a += 0.05) {
    const c = lighten(primaryColor, a);
    if (contrastRatio(c, SURFACE) >= 5) return c;
  }
  return '#ffffff';
}

/** Variables CSS dérivées de la couleur principale (déjà validée en hexadécimal par le serveur). */
export function themeVars(primaryColor: string): Record<string, string> {
  return {
    '--color-crimson': primaryColor,
    '--color-crimson-deep': darken(primaryColor),
    '--color-signal': signalColor(primaryColor),
    '--on-accent': textOn(primaryColor),
  };
}
