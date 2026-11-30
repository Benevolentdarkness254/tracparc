// Avatar — the account face of the app.
//
// The product has no avatar upload: a photo would be another identity field to
// police, another column to sync and another thing to fail offline. So the
// circle is drawn from what the app already knows for certain — the person's
// name (their initials) or the tail of their phone number. It renders the same
// on every device, needs no network, and never shows a broken image.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';

export interface AvatarProps {
  /** Full name of the person (e.g. "Amina Otieno"). */
  name?: string | null;
  /** Phone number — used only when there is no name to draw initials from. */
  phone?: string | null;
  /** Diameter in points. */
  size?: number;
  /** When set the avatar becomes a button (the account door). */
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

// initialsFor turns a name into at most two letters. A name with several words
// uses the first and the last ("Amina Otieno" -> "AO"), because in Kenya the
// middle name is often the one people do not answer to. A single word gives its
// first two letters.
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
