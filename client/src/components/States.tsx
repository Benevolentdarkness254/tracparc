// Full-width empty/error/loading states. Centered icon + headline + body + one
// action, so every list has a deliberate zero/data-failure/fetching treatment.
// Colors from useTheme(); icons are MaterialCommunityIcons per the design system.
import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, type } from '../theme/tokens';

function StateShell({
  icon,
  title,
  message,
  children,
  testID,
}: {
  icon: string;
  title: string;
  message?: string;
  children?: React.ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={styles.container} accessibilityLabel={title}>
      <MaterialCommunityIcons name={icon as never} size={48} color={colors.onSurfaceVariant} />
      <Text style={[type.headlineSm, { color: colors.onSurface, marginTop: spacing.md, textAlign: 'center' }]}>
        {title}
      </Text>
      {!!message && (
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant, marginTop: spacing.sm, textAlign: 'center' }]}>
          {message}
        </Text>
      )}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

export function EmptyState({
  title = 'Nothing here yet',
  message,
  actionLabel,
  onAction,
  icon = 'inbox-outline',
  testID,
}: {
  title?: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: string;
  testID?: string;
}) {
  return (
    <StateShell icon={icon} title={title} message={message} testID={testID}>
      {actionLabel && onAction ? (
        <PrimaryButton title={actionLabel} onPress={onAction} testID={testID ? `${testID}-action` : undefined} />
      ) : null}
    </StateShell>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  icon = 'alert-circle-outline',
  testID,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  icon?: string;
  testID?: string;
}) {
  return (
    <StateShell icon={icon} title={title} message={message} testID={testID}>
      {onRetry ? (
        <SecondaryButton title="Try again" onPress={onRetry} testID={testID ? `${testID}-retry` : undefined} />
      ) : null}
    </StateShell>
  );
}

export function LoadingState({ label = 'Loading…', testID }: { label?: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={styles.container} accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[type.bodyMd, { color: colors.onSurfaceVariant, marginTop: spacing.md }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  actions: { marginTop: spacing.lg, width: '100%', maxWidth: 280 },
});
