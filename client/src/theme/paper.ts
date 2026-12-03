// react-native-paper theme derived from the tokens. Paper only understands its MD3Colors
// subset, so surface-container tiers live in tokens.ts. Flat depth: every elevation is `card`.

import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';
import { darkColors, lightColors, type ThemeColors } from './tokens';

function buildTheme(base: MD3Theme, c: ThemeColors): MD3Theme {
  return {
    ...base,
    roundness: 8,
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
