// TracPrac design tokens — "Refined Minimal"; dependency-free so native, web and tests
// can import it. Components must read colours from the RESOLVED theme via useTheme(),
// never import lightColors/darkColors; type/spacing/radius may be imported statically.

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** The five seed colours. */
export const brand = {
  electricSapphire: '#0B60FE',
  inkBlack: '#01090C',
  white: '#FFFFFF',
  oceanTwilight: '#3149C4',
  skyAqua: '#0ACEFF',
} as const;

// Full MD3 colour-role set plus surface-container tiers, a mode-aware `card` and `scrim`.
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
  card: string;
  scrim: string;
}

// Light — off-white canvas, white cards, sapphire CTA, ocean-twilight secondary.
export const lightColors: ThemeColors = {
  primary: brand.electricSapphire,
  onPrimary: brand.white,
  primaryContainer: brand.electricSapphire,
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
  background: '#F6F8FB',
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
  outlineVariant: '#E6EAF0',
  inverseSurface: '#0E141B',
  inverseOnSurface: '#F5F7FA',
  inversePrimary: brand.oceanTwilight,
  card: brand.white,
  scrim: 'rgba(6, 12, 20, 0.40)',
};

// Dark — lifted near-black canvas with cards one tier above, same CTAs and accents.
export const darkColors: ThemeColors = {
  primary: '#7AA6FF',
  onPrimary: '#0A0F14',
  primaryContainer: brand.electricSapphire,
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
  background: '#0A0F14',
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
  outlineVariant: '#232A33',
  inverseSurface: '#E6ECF2',
  inverseOnSurface: '#0E141B',
  inversePrimary: brand.oceanTwilight,
  card: '#12171E',
  scrim: 'rgba(0, 0, 0, 0.60)',
};

// Derived parcel status colours (status comes from the custody log, never a field).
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

export const darkStatusColors: Record<ParcelStatus, StatusColor> = {
  registered: { bg: '#1B2550', fg: '#BAC6FF', label: 'Registered' },
  with_vehicle: { bg: '#3D3200', fg: '#F5D98A', label: 'With vehicle' },
  in_transit: { bg: '#063744', fg: '#9BE9FF', label: 'In transit' },
  at_depot: { bg: '#172452', fg: '#AFC0FF', label: 'At depot' },
  delivered: { bg: '#14381F', fg: '#A9D9B0', label: 'Delivered' },
};

// Outbox sync states reuse the status semantics.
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

// 4px baseline grid, with an extra-generous xxl for airy section breaks.
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 40 } as const;

// Soft radii; `full` is reserved for status pills, chips and progress counters.
export const radius = { sm: 4, base: 8, md: 10, lg: 14, xl: 20, full: 9999 } as const;

// Inter only; family names must match the keys passed to useFonts in the layout.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

// Type scale; headlineXl drops to 26 on <640px via the responsive helpers.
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
