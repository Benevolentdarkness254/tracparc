// Connectivity + in-app messaging components.
// OfflineBanner: slim top strip telling users changes are saved on-device.
// ProgressBar: tier/step progress with role-derived fill.
// Snackbar: bottom toast on inverse surfaces, auto-dismissing.
// All colors from useTheme() so dark mode is correct.
import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useResponsive } from '../theme/responsive';
import { radius, spacing, type } from '../theme/tokens';

export function OfflineBanner({
  visible,
  text,
  testID,
}: {
  visible: boolean;
  /** Overrides the default offline text — used to show a queued-events state. */
  text?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  if (!visible) return null;
  return (
    <View
      testID={testID}
      accessibilityLabel={text ?? 'Offline — changes saved on this device'}
      style={[styles.offline, { backgroundColor: colors.secondaryContainer }]}
    >
      <MaterialCommunityIcons name="wifi-off" size={16} color={colors.onSecondaryContainer} />
      <Text style={[type.labelSm, { color: colors.onSecondaryContainer, marginLeft: spacing.sm }]}>
        {text ?? 'Offline — changes saved on this device'}
      </Text>
    </View>
  );
}

export function ProgressBar({
  progress,
  testID,
  label,
}: {
  progress: number; // 0..1
  testID?: string;
  label?: string;
}) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <View testID={testID} accessibilityLabel={label ?? `Progress ${Math.round(pct * 100)}%`}>
      {label ? (
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant, marginBottom: spacing.xs }]}>
          {label}
        </Text>
      ) : null}
      <View style={[styles.track, { backgroundColor: colors.surfaceContainerHigh }]}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: colors.primary }]} />
      </View>
    </View>
  );
}

export function Snackbar({
  message,
  visible,
  onDismiss,
  duration = 3500,
  actionLabel,
  onAction,
  testID,
}: {
  message: string;
  visible: boolean;
  onDismiss: () => void;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const { isMobile } = useResponsive();
  const opacity = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: 160,
      useNativeDriver: true,
    }).start();
    if (!visible || !message) return;
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [visible, message, duration, onDismiss, opacity]);

  if (!visible) return null;
  return (
    <Animated.View
      testID={testID}
      accessibilityLabel={message}
      style={[
        styles.snackbar,
        {
          backgroundColor: colors.inverseSurface,
          opacity,
          // Clear the bottom tab bar on phones so the toast never covers nav.
          bottom: isMobile ? 76 : spacing.lg,
        },
      ]}
    >
      <Text style={[type.bodyMd, { color: colors.inverseOnSurface, flex: 1 }]}>{message}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel}>
          <Text style={[type.labelMd, { color: colors.primary, marginLeft: spacing.md }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  track: { height: 8, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
  snackbar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.base,
    elevation: 6,
  },
});
