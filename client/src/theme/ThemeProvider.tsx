// Resolves the user's theme mode (system/light/dark) into concrete colors and a
// Paper theme, loads Inter, and exposes everything through useTheme(). This is
// the ONLY place components should get colors from — never import lightColors /
// darkColors directly, or dark mode will silently break.
//
// Mode preference persists in the SQLite config_cache (no extra dependency).
// Hydration and persistence are guarded so web/test environments without native
// SQLite degrade to the system theme instead of crashing.
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';
import { PaperProvider, type MD3Theme } from 'react-native-paper';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  darkColors,
  darkStatusColors,
  darkSyncColors,
  lightColors,
  statusColors,
  syncColors,
  type ParcelStatus,
  type ResolvedTheme,
  type StatusColor,
  type SyncColor,
  type ThemeColors,
  type ThemeMode,
} from './tokens';
import { paperDarkTheme, paperLightTheme } from './paper';
import { applyBrand } from './branding';
import { useResolvedBranding } from './BrandProvider';
import { useThemeMode } from './themeStore';
import { getPreference, setPreference } from '../lib/db/preferences';

const THEME_KEY = 'ui.theme_mode';

export interface ThemeContextValue {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  isDark: boolean;
  colors: ThemeColors;
  statusColors: Record<ParcelStatus, StatusColor>;
  syncColors: Record<'pending' | 'sent' | 'parked', SyncColor>;
  paper: MD3Theme;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Test-only provider: fixed light palette, no font loading or SQLite hydration. */
export function ThemeTestProvider({
  children,
  dark = false,
}: {
  children: ReactNode;
  dark?: boolean;
}) {
  const colors = dark ? darkColors : lightColors;
  const value = useMemo<ThemeContextValue>(
    () => ({
      mode: dark ? 'dark' : 'light',
      resolved: dark ? 'dark' : 'light',
      isDark: dark,
      colors,
      statusColors: dark ? darkStatusColors : statusColors,
      syncColors: dark ? darkSyncColors : syncColors,
      paper: dark ? paperDarkTheme : paperLightTheme,
      setMode: () => {},
    }),
    [dark, colors],
  );
  return (
    <ThemeContext.Provider value={value}>
      <PaperProvider theme={value.paper}>{children}</PaperProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within <ThemeProvider>');
  return ctx;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const mode = useThemeMode((s) => s.mode);
  const setMode = useThemeMode((s) => s.setMode);
  const systemScheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // Hydrate the saved mode once, then mark ready so persistence doesn't clobber
  // the saved value with the initial 'system' default on first render.
  useEffect(() => {
    const saved = getPreference<ThemeMode>(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      useThemeMode.getState().setMode(saved);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    setPreference(THEME_KEY, mode);
  }, [mode, ready]);

  const resolved: ResolvedTheme =
    mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  const isDark = resolved === 'dark';
  // Per-SACCO branding (D9) overlaid on the refined default theme. Empty fields
  // fall through to the default tokens, so an unbranded/offline SACCO is unchanged.
  const branding = useResolvedBranding();

  const value = useMemo<ThemeContextValue>(() => {
    const colors = applyBrand(isDark ? darkColors : lightColors, branding, isDark);
    const basePaper = isDark ? paperDarkTheme : paperLightTheme;
    // Carry the tenant brand onto Paper's primary/secondary/tertiary so Paper
    // components (dialogs, menus) match; surfaces stay from the base theme.
    const paper: MD3Theme =
      branding.primary_color || branding.secondary_color || branding.accent_color
        ? {
            ...basePaper,
            colors: {
              ...basePaper.colors,
              primary: colors.primary,
              onPrimary: colors.onPrimary,
              secondary: colors.secondary,
              tertiary: colors.tertiary,
            },
          }
        : basePaper;
    return {
      mode,
      resolved,
      isDark,
      colors,
      statusColors: isDark ? darkStatusColors : statusColors,
      syncColors: isDark ? darkSyncColors : syncColors,
      paper,
      setMode,
    };
  }, [mode, resolved, isDark, branding, setMode]);

  // Brief splash while Inter loads / preference hydrates. fontError still lets
  // the app render with fallback fonts rather than hanging.
  if (!ready || (!fontsLoaded && !fontError)) return null;

  return (
    <ThemeContext.Provider value={value}>
      <PaperProvider theme={value.paper}>{children}</PaperProvider>
    </ThemeContext.Provider>
  );
}
