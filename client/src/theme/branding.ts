// Per-SACCO branding (ANCHOR §17 D9): a SACCO onboards with its OWN colours and logo.
// Offline-first: every field is optional and empty means the bundled default. Only the
// brand roles are overridden, so a rebrand can never break contrast or dark mode.
import { type ThemeColors } from './tokens';

/** Wire shape from GET /v1/config/branding; empty string = no override. */
export interface SaccoBranding {
  logo_url: string;
  primary_color: string;
  on_primary_color: string;
  secondary_color: string;
  accent_color: string;
}

/** No branding configured → the bundled default theme. */
export const DEFAULT_BRANDING: SaccoBranding = {
  logo_url: '',
  primary_color: '',
  on_primary_color: '',
  secondary_color: '',
  accent_color: '',
};

export function hasBranding(b: SaccoBranding): boolean {
  return !!(b.logo_url || b.primary_color || b.secondary_color || b.accent_color);
}

// Overlay brand colours on a base palette; empty fields fall through. Returns the base when unset.
export function applyBrand(base: ThemeColors, b: SaccoBranding, isDark: boolean): ThemeColors {
  if (!b.primary_color && !b.secondary_color && !b.accent_color) return base;
  // Readable text on the tenant's primary fill (dark ink in dark mode, white in light).
  const onPrimary = b.on_primary_color || (isDark ? '#0A0F14' : '#FFFFFF');
  return {
    ...base,
    primary: b.primary_color || base.primary,
    onPrimary: b.primary_color ? onPrimary : base.onPrimary,
    primaryContainer: b.primary_color || base.primaryContainer,
    onPrimaryContainer: b.primary_color ? onPrimary : base.onPrimaryContainer,
    secondary: b.secondary_color || base.secondary,
    inversePrimary: b.secondary_color || base.inversePrimary,
    tertiary: b.accent_color || base.tertiary,
  };
}