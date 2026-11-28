// react-native-paper theme derived from the Operations Enterprise tokens.
// Paper only understands its MD3Colors subset, so the surface-container tiers
// live in tokens.ts for custom components; here we map the roles Paper uses.
// Flat, outline-based depth: every elevation level resolves to the card surface
// (no tinted MD3 shadows). roundness 1 => Button 5px / Card 3px / input 1px,
// matching the utilitarian small-radius language; custom components use
// tokens.radius (base 4 / lg 8) directly.

import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';
import { darkColors, lightColors, type ThemeColors } from './tokens';

function buildTheme(base: MD3Theme, c: ThemeColors): MD3Theme {
  return {
    ...base,
    roundness: 1,
    colors: {
      ...base.colors,
      primary: c.primary,
      onPrimary: c.onPrimary,
      primaryContainer: c.primaryContainer,
      onPrimaryContainer: c.onPrimaryContainer,
      secondary: c.secondary,
      onSecondary: c.onSecondary,
      secondaryContainer: c.secondaryContainer,
      onSecondaryContainer: c.onSecondaryContainer,
      tertiary: c.tertiary,
      onTertiary: c.onTertiary,
      tertiaryContainer: c.tertiaryContainer,
      onTertiaryContainer: c.onTertiaryContainer,
      error: c.error,
      onError: c.onError,
      errorContainer: c.errorContainer,
      onErrorContainer: c.onErrorContainer,
      background: c.background,
      onBackground: c.onBackground,
      surface: c.surface,
      onSurface: c.onSurface,
      surfaceVariant: c.surfaceVariant,
      onSurfaceVariant: c.onSurfaceVariant,
      outline: c.outline,
      outlineVariant: c.outlineVariant,
      inverseSurface: c.inverseSurface,
      inverseOnSurface: c.inverseOnSurface,
      inversePrimary: c.inversePrimary,
      scrim: c.scrim,
      // Flat depth — no tinted elevation overlays.
      elevation: {
        level0: c.background,
        level1: c.card,
        level2: c.card,
        level3: c.card,
        level4: c.card,
        level5: c.card,
      },
    },
  };
}

export const paperLightTheme: MD3Theme = buildTheme(MD3LightTheme, lightColors);
export const paperDarkTheme: MD3Theme = buildTheme(MD3DarkTheme, darkColors);
