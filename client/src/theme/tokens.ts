// TracPrac design tokens — "Refined Minimal" system.
// A calmer, more editorial take on the brand: a soft off-white canvas (light) /
// lifted near-black (dark) so white cards float without shadows, hairline
// borders, generous whitespace, a single vivid sapphire accent, and softer
// corners. Dependency-free so native, web and tests can import it without
// pulling UI libs.
//
// NOTE: this retunes the earlier "Operations Enterprise" palette. The canonical
// spec in ~/Projects/tracparc/docs/client/DESIGN.md should be updated to match.
//
// Brand seed colours (user-supplied 19 Nov 2026), kept verbatim for the primary
// CTA and accents; all other roles are tonal derivatives of these five:
//   electric sapphire #0B60FE · ink black #01090C · white #FFFFFF
//   ocean twilight   #3149C4 · sky aqua #0ACEFF
//
// DARK-MODE RULE: components must read colors from the RESOLVED theme via
// useTheme() (src/theme/ThemeProvider), never import lightColors/darkColors
// directly. Typography/spacing/radius are mode-agnostic and may be imported
// statically. `card` is the one mode-dependent semantic surface (light: white,
// dark: one tier above the canvas) — always use colors.card for card surfaces.

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** The five seed colours, exported so docs/tests can assert the exact brand. */
export const brand = {
  electricSapphire: '#0B60FE',
  inkBlack: '#01090C',
  white: '#FFFFFF',
  oceanTwilight: '#3149C4',
  skyAqua: '#0ACEFF',
} as const;

// Full MD3 color-role set (camelCase, mirrors react-native-paper) plus the
// surface-container tiers, a mode-aware `card` semantic, and `scrim`.
export interface ThemeColors {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  // Mode-aware elevated container (cards, tables, inputs, sheets).
  card: string;
  scrim: string;
}

// Light — soft off-white canvas with white cards floating above it (depth via
// layering, not shadow), electric-sapphire CTA, ocean-twilight secondary, and a
// sky-aqua accent. Hairline borders are a very light cool grey.
export const lightColors: ThemeColors = {
  primary: brand.electricSapphire,
  onPrimary: brand.white,
  primaryContainer: brand.electricSapphire, // brand CTA fill, white text
  onPrimaryContainer: brand.white,
  secondary: brand.oceanTwilight,
  onSecondary: brand.white,
  secondaryContainer: '#E7EBFF',
  onSecondaryContainer: '#26379A',
  tertiary: brand.skyAqua,
  onTertiary: brand.inkBlack,
  tertiaryContainer: '#DCF7FF',
  onTertiaryContainer: '#054A5E',
  error: '#B3261E',
  onError: brand.white,
  errorContainer: '#FDE7E4',
  onErrorContainer: '#93000A',
  background: '#F6F8FB', // soft cool canvas — lets white cards read as floating
  onBackground: '#0E141B',
  surface: brand.white,
  onSurface: '#0E141B',
  surfaceVariant: '#EEF1F6',
  onSurfaceVariant: '#5B6675',
  surfaceDim: '#E3E8EF',
  surfaceBright: brand.white,
  surfaceContainerLowest: brand.white,
  surfaceContainerLow: '#F2F5F9',
  surfaceContainer: '#EBEFF5',
  surfaceContainerHigh: '#E4E9F1',
  surfaceContainerHighest: '#DDE3EC',
  outline: '#8A94A2',
  outlineVariant: '#E6EAF0', // hairline border — barely-there separation
  inverseSurface: '#0E141B',
  inverseOnSurface: '#F5F7FA',
  inversePrimary: brand.oceanTwilight,
  card: brand.white,
  scrim: 'rgba(6, 12, 20, 0.40)',
};

// Dark — a lifted near-black canvas (softer than pure ink) with cards one tier
// above it, the same electric-sapphire CTA (white text), and sky-aqua accents
// bright enough to read on dark. Hairline borders are a low-contrast slate.
export const darkColors: ThemeColors = {
  primary: '#7AA6FF', // sapphire tint for accessible accent text/icons on dark
  onPrimary: '#0A0F14',
  primaryContainer: brand.electricSapphire, // brand CTA fill kept in dark
  onPrimaryContainer: brand.white,
  secondary: '#AEBBFF',
  onSecondary: '#0A1638',
  secondaryContainer: '#232E5C',
  onSecondaryContainer: '#DDE3FF',
  tertiary: brand.skyAqua,
  onTertiary: brand.inkBlack,
  tertiaryContainer: '#0A4252',
  onTertiaryContainer: '#CFF6FF',
  error: '#FFB4AB',
  onError: '#690005',
  errorContainer: '#93000A',
  onErrorContainer: '#FFDAD6',
  background: '#0A0F14', // lifted near-black — gentle, not the harsh pure ink
  onBackground: '#E8EDF3',
  surface: '#0A0F14',
  onSurface: '#E8EDF3',
  surfaceVariant: '#1A2029',
  onSurfaceVariant: '#A7B2BF',
  surfaceDim: '#0A0F14',
  surfaceBright: '#222A34',
  surfaceContainerLowest: '#06090D',
  surfaceContainerLow: '#10151C',
  surfaceContainer: '#161C24',
  surfaceContainerHigh: '#1D242D',
  surfaceContainerHighest: '#242C36',
  outline: '#5E6B78',
  outlineVariant: '#232A33', // hairline border — subtle separation on dark
  inverseSurface: '#E6ECF2',
  inverseOnSurface: '#0E141B',
  inversePrimary: brand.oceanTwilight,
  card: '#12171E', // one tier above the canvas
  scrim: 'rgba(0, 0, 0, 0.60)',
};

// Derived parcel status (from the custody log, never a mutable field). Semantic
// data-viz palette, kept distinct from the saturated brand blue. Blue/aqua
// shades echo the new seed colours; amber and green remain for their universal
// warning/success meaning.
export type ParcelStatus =
  | 'registered'
  | 'with_vehicle'
  | 'in_transit'
  | 'at_depot'
  | 'delivered';

export interface StatusColor {
  bg: string;
  fg: string;
  label: string;
}

export const statusColors: Record<ParcelStatus, StatusColor> = {
  registered: { bg: '#E4E9FF', fg: '#223490', label: 'Registered' },
  with_vehicle: { bg: '#FFF4D6', fg: '#7A5600', label: 'With vehicle' },
  in_transit: { bg: '#D6F8FF', fg: '#07556B', label: 'In transit' },
  at_depot: { bg: '#E1ECFF', fg: '#1C3C8C', label: 'At depot' },
  delivered: { bg: '#DCFCE7', fg: '#166534', label: 'Delivered' },
};

// Dark status chips: dark saturated containers + light text (same hue semantics).
export const darkStatusColors: Record<ParcelStatus, StatusColor> = {
  registered: { bg: '#1B2550', fg: '#BAC6FF', label: 'Registered' },
  with_vehicle: { bg: '#3D3200', fg: '#F5D98A', label: 'With vehicle' },
  in_transit: { bg: '#063744', fg: '#9BE9FF', label: 'In transit' },
  at_depot: { bg: '#172452', fg: '#AFC0FF', label: 'At depot' },
  delivered: { bg: '#14381F', fg: '#A9D9B0', label: 'Delivered' },
};

// Outbox / sync surface states reuse the status semantics.
export interface SyncColor {
  bg: string;
  fg: string;
}
export const syncColors: Record<'pending' | 'sent' | 'parked', SyncColor> = {
  pending: { bg: '#D6F8FF', fg: '#07556B' },
  sent: { bg: '#DCFCE7', fg: '#166534' },
  parked: { bg: '#FFDAD6', fg: '#93000A' },
};
export const darkSyncColors: Record<'pending' | 'sent' | 'parked', SyncColor> = {
  pending: { bg: '#063744', fg: '#9BE9FF' },
  sent: { bg: '#14381F', fg: '#A9D9B0' },
  parked: { bg: '#93000A', fg: '#FFDAD6' },
};

// Spacing — strict 4px baseline grid, with an extra-generous xxl for airy
// section breaks in the minimal layout.
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 40 } as const;

// Radius — Refined Minimal "Soft": a gentle, modern roundness (base 8) that is
// welcoming without feeling pillowy. `full` stays reserved for status pills,
// chips and progress counters.
export const radius = { sm: 4, base: 8, md: 10, lg: 14, xl: 20, full: 9999 } as const;

// Inter only. Family names must match the keys passed to useFonts in the layout.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

// Exact type scale, refined for an editorial feel: large headings carry a
// slightly tighter negative tracking so they read crisp and intentional.
// headline-xl scales to 26 on <640px (handled by responsive helpers at the
// screen level, not here).
export const type = {
  headlineXl: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 40, letterSpacing: -0.4 },
  headlineLg: { fontFamily: fonts.semiBold, fontSize: 24, lineHeight: 32, letterSpacing: -0.2 },
  headlineMd: { fontFamily: fonts.semiBold, fontSize: 20, lineHeight: 28, letterSpacing: -0.1 },
  headlineSm: { fontFamily: fonts.semiBold, fontSize: 16, lineHeight: 24 },
  bodyLg: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyMd: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  bodySm: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  labelMd: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  labelSm: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
} as const;
