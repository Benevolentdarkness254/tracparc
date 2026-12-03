// Initials avatar: the product has no avatar upload, so the face is drawn from
// the name or phone — offline, deterministic, never a broken image.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';

export interface AvatarProps {
  name?: string | null;
  phone?: string | null;
  size?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

// First + last initials: the middle name is often unused in Kenya.
export function initialsFor(name?: string | null, phone?: string | null): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words[words.length - 1];
  if (first && last && words.length >= 2) {
    return (first.charAt(0) + last.charAt(0)).toUpperCase();
  }
  if (first) {
    return first.slice(0, 2).toUpperCase();
  }
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length >= 2) return digits.slice(-2);
  return '?';
}

export function Avatar({
  name,
  phone,
  size = 36,
  onPress,
  accessibilityLabel,
  testID,
}: AvatarProps) {
  const { colors } = useTheme();
  const initials = initialsFor(name, phone);
  const label = accessibilityLabel ?? (name ? `${name} — account` : 'Account');

  const circle = (
    <View
      testID={testID ? `${testID}-circle` : undefined}
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.primaryContainer,
          borderColor: colors.outlineVariant,
        },
      ]}
    >
      <Text
        style={[
          type.labelMd,
          { color: colors.onPrimaryContainer, fontSize: Math.max(12, Math.round(size * 0.38)) },
        ]}
      >
        {initials}
      </Text>
    </View>
  );

  if (!onPress) {
    return (
      <View testID={testID} accessibilityLabel={label}>
        {circle}
      </View>
    );
  }

  return (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={styles.button}
    >
      {circle}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  button: {
    borderRadius: radius.full,
    padding: spacing.xs,
  },
});
