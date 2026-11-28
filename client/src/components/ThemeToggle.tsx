// One-tap theme switcher: a single icon button that cycles System → Light → Dark.
// Replacing the old three-way segmented control keeps app bars uncluttered on
// phones (where the wide control overlapped titles). The icon reflects the
// currently selected mode; the persisted value still lives in useTheme().
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type ThemeMode } from '../theme/tokens';

const MODES: ThemeMode[] = ['system', 'light', 'dark'];

const ICONS: Record<ThemeMode, string> = {
  system: 'theme-light-dark',
  light: 'weather-sunny',
  dark: 'weather-night',
};

const LABELS: Record<ThemeMode, string> = {
  system: 'System theme',
  light: 'Light theme',
  dark: 'Dark theme',
};

export function ThemeToggle({ testID = 'theme-toggle' }: { testID?: string }) {
  const { colors, mode, setMode } = useTheme();
  const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length] ?? 'system';

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${LABELS[mode]}. Tap for ${LABELS[next].toLowerCase()}`}
      onPress={() => setMode(next)}
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? colors.primaryContainer : colors.surfaceContainerLow,
          borderColor: colors.outlineVariant,
        },
      ]}
    >
      <MaterialCommunityIcons name={ICONS[mode] as never} size={22} color={colors.onSurface} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    borderRadius: radius.base,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xs,
  },
});
