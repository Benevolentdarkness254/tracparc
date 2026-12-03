// Resolves the user's theme mode into concrete colors and a Paper theme, loads Inter, and exposes
// them via useTheme() — the ONLY place components get colors from (never import lightColors/
// darkColors; dark mode silently breaks). Mode persists in config_cache; web/tests fall back to system.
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

  // Hydrate the saved mode once before marking ready, so persistence can't clobber it.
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
  // Overlay per-SACCO branding (D9); empty fields fall through, so unbranded/offline is unchanged.
  const branding = useResolvedBranding();

  const value = useMemo<ThemeContextValue>(() => {
    const colors = applyBrand(isDark ? darkColors : lightColors, branding, isDark);
    const basePaper = isDark ? paperDarkTheme : paperLightTheme;
    // Carry the tenant brand onto Paper's primary/secondary/tertiary; surfaces stay from base.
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

  // Brief splash while Inter loads/hydrates; fontError still renders with fallback fonts.
  if (!ready || (!fontsLoaded && !fontError)) return null;

  return (
    <ThemeContext.Provider value={value}>
      <PaperProvider theme={value.paper}>{children}</PaperProvider>
    </ThemeContext.Provider>
  );
}
