// Per-SACCO branding (ANCHOR §17 D9) — the tenant's logo + brand colours,
// overlaid onto the refined default theme. The app is SACCO-agnostic in data
// (D1–D3) and now in identity: a SACCO onboards with its OWN colours and logo.
//
// Offline-first: every field is optional. Empty = "use the bundled default
// tier" (the Refined Minimal sapphire theme + bundled logo), so a fresh or
// offline install always renders. Only the brand roles are overridden — surfaces,
// text and semantic colours stay from the default theme, so a rebrand can never
// break contrast or dark mode.
import { type ThemeColors } from './tokens';

/** Wire shape returned by GET /v1/config/branding (empty string = no override). */
export interface SaccoBranding {
  logo_url: string;
  primary_color: string;
  on_primary_color: string;
  secondary_color: string;
  accent_color: string;
}

/** No branding configured → the bundled default theme is used everywhere. */
export const DEFAULT_BRANDING: SaccoBranding = {
  logo_url: '',
  primary_color: '',
  on_primary_color: '',
  secondary_color: '',
  accent_color: '',
};

/** True when the branding carries at least one override worth applying. */
export function hasBranding(b: SaccoBranding): boolean {
  return !!(b.logo_url || b.primary_color || b.secondary_color || b.accent_color);
}

/**
 * Overlay a SACCO's brand colours onto a base (light/dark) palette. Empty fields
 * fall through to the base token, so a partial brand (e.g. only a logo) still
 * gets a coherent theme. Returns the base unchanged when nothing is set.
 */
export function applyBrand(base: ThemeColors, b: SaccoBranding, isDark: boolean): ThemeColors {
  if (!b.primary_color && !b.secondary_color && !b.accent_color) return base;
  // Readable text on the tenant's primary fill: dark ink on a bright brand in
  // dark mode, white on a deep brand in light mode — unless they set it.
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