// TracPrac design tokens — blue/aqua "Electric Sapphire" system.
// Canonical source: ~/Projects/tracparc/docs/client/DESIGN.md (light) and the
// derived dark scheme in .opencode/plan/ui-design-spec.md §9. Dependency-free so
// native, web and tests can import it without pulling UI libs.
//
// Brand seed colours (user-supplied 19 Nov 2026), used verbatim for the primary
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

// Light — white canvas, electric-sapphire CTA, ocean-twilight secondary,
// sky-aqua accent.
export const lightColors: ThemeColors = {
  primary: brand.electricSapphire,
  onPrimary: brand.white,
  primaryContainer: brand.electricSapphire, // brand CTA fill, white text
  onPrimaryContainer: brand.white,
  secondary: brand.oceanTwilight,
  onSecondary: brand.white,
  secondaryContainer: '#E4E9FF',
  onSecondaryContainer: '#223490',
  tertiary: brand.skyAqua,
  onTertiary: brand.inkBlack,
  tertiaryContainer: '#D6F8FF',
  onTertiaryContainer: '#054A5E',
  error: '#B3261E',
  onError: brand.white,
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
  background: brand.white,
  onBackground: brand.inkBlack,
  surface: brand.white,
  onSurface: brand.inkBlack,
  surfaceVariant: '#EEF2F7',
  onSurfaceVariant: '#4A5561',
  surfaceDim: '#DAE3EE',
  surfaceBright: brand.white,
  surfaceContainerLowest: brand.white,
  surfaceContainerLow: '#F5F8FC',
  surfaceContainer: '#EDF2F8',
  surfaceContainerHigh: '#E4EBF3',
  surfaceContainerHighest: '#DAE3EE',
  outline: '#7A8795',
  outlineVariant: '#D4DCE5',
  inverseSurface: brand.inkBlack,
  inverseOnSurface: brand.white,
  inversePrimary: brand.oceanTwilight,
  card: brand.white,
  scrim: 'rgba(1, 9, 12, 0.45)',
};

// Dark — ink-black canvas with the same electric-sapphire CTA (white text) and
// sky-aqua accents bright enough to read on near-black.
export const darkColors: ThemeColors = {
  primary: '#7AA6FF', // sapphire tint for accessible accent text/icons on dark
  onPrimary: brand.inkBlack,
  primaryContainer: brand.electricSapphire, // brand CTA fill kept in dark
  onPrimaryContainer: brand.white,
  secondary: '#BAC6FF',
  onSecondary: '#0A1638',
  secondaryContainer: '#253261',
  onSecondaryContainer: '#DDE3FF',
  tertiary: brand.skyAqua,
  onTertiary: brand.inkBlack,
  tertiaryContainer: '#0A4A5C',
  onTertiaryContainer: '#CFF6FF',
  error: '#FFB4AB',
  onError: '#690005',
  errorContainer: '#93000A',
  onErrorContainer: '#FFDAD6',
  background: brand.inkBlack,
  onBackground: '#F2F6FA',
  surface: brand.inkBlack,
  onSurface: '#F2F6FA',
  surfaceVariant: '#1B2630',
  onSurfaceVariant: '#B7C4D0',
  surfaceDim: brand.inkBlack,
  surfaceBright: '#23313C',
  surfaceContainerLowest: '#050B0F',
  surfaceContainerLow: '#0C151B',
  surfaceContainer: '#121D25',
  surfaceContainerHigh: '#1A2731',
  surfaceContainerHighest: '#23313C',
  outline: '#6B7B88',
  outlineVariant: '#31414D',
  inverseSurface: '#E6EDF3',
  inverseOnSurface: '#10171D',
  inversePrimary: brand.oceanTwilight,
  card: '#0C151B', // one tier above the ink-black canvas
  scrim: 'rgba(0, 0, 0, 0.7)',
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

// Spacing — strict 4px baseline grid.
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

// Radius — Operations Enterprise "Soft": base 4, lg 8 (modals/large cards only),
// full reserved for status pills/counters.
export const radius = { sm: 2, base: 4, md: 6, lg: 8, xl: 12, full: 9999 } as const;

// Inter only. Family names must match the keys passed to useFonts in the layout.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

// Exact type scale from DESIGN.md. headline-xl scales to 26 on <640px (handled
// by responsive helpers at the screen level, not here).
export const type = {
  headlineXl: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 40, letterSpacing: -0.32 },
  headlineLg: { fontFamily: fonts.semiBold, fontSize: 24, lineHeight: 32 },
  headlineMd: { fontFamily: fonts.semiBold, fontSize: 20, lineHeight: 28 },
  headlineSm: { fontFamily: fonts.semiBold, fontSize: 16, lineHeight: 24 },
  bodyLg: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyMd: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  bodySm: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  labelMd: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  labelSm: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
} as const;
