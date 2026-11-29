// Packet S14 — registry administration overview (ops managers + tech admins).
// Displays per-domain source mode / staleness and links to import, manual entry
// (routes), review and history. No write-back, no DELETE UI (ANCHOR §13 module ii).
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  Card,
  DataRow,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { useConfigState, useConflicts } from '../../../src/features/registry/useRegistry';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];
type Tone = 'neutral' | 'danger' | 'success';

// A small semantic pill. Colours come from the resolved theme so dark mode is
// correct; geometry/type from tokens. (The shared StatusChip is for parcel
// statuses, not config staleness, hence this local variant.)
function ToneChip({
  label,
  tone,
  testID,
}: {
  label: string;
  tone: Tone;
  testID?: string;
}) {
  const { colors } = useTheme();
  const palette =
    tone === 'danger'
      ? { bg: colors.errorContainer, fg: colors.onErrorContainer }
      : tone === 'success'
        ? { bg: colors.secondaryContainer, fg: colors.onSecondaryContainer }
        : { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant };
  return (
    <View
      testID={testID}
      accessibilityLabel={label}
      style={[styles.chip, { backgroundColor: palette.bg }]}
    >
      <Text style={[type.labelSm, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

export default function RegistryIndexScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const allowed = !!role && ADMIN_ROLES.includes(role);
  const { data: domains, isLoading, isError, refetch } = useConfigState();
  const { data: conflicts } = useConflicts();
  const conflictCount = conflicts?.length ?? 0;

  if (!allowed) {
    return (
      <Screen title="Registry" testID="registry-screen">
        <EmptyState
          icon="lock-outline"
          title="Registry administration"
          message="Registry administration is available to ops managers and tech admins"
          testID="registry-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen title="Registry" testID="registry-screen">
      <View style={styles.actions}>
        <PrimaryButton
          title="Import"
          onPress={() => router.push('/registry/import')}
          testID="registry-import"
        />
        <SecondaryButton
          title={`Review queue (${conflictCount})`}
          onPress={() => router.push('/registry/conflicts')}
          testID="registry-conflicts"
        />
        <SecondaryButton
          title="History"
          onPress={() => router.push('/registry/history')}
          testID="registry-history"
        />
        <SecondaryButton
          title="Edit routes"
          onPress={() => router.push('/registry/routes')}
          testID="registry-routes"
        />
        <SecondaryButton
          title="Branding"
          onPress={() => router.push('/registry/branding')}
          testID="registry-branding"
        />
      </View>

      {isLoading ? (
        <LoadingState label="Loading registry…" testID="registry-loading" />
      ) : isError || !domains ? (
        <ErrorState
          message="Could not load registry state."
          onRetry={() => void refetch()}
          testID="registry-error"
        />
      ) : domains.length === 0 ? (
        <EmptyState
          title="No domains"
          message="Configured reference-data domains will appear here."
          testID="registry-empty"
        />
      ) : (
        <View style={styles.list}>
          {domains.map((row) => (
            <Card key={row.domain} testID={`registry-state-row-${row.domain}`} style={styles.row}>
              <Text
                testID={`registry-domain-${row.domain}`}
                accessibilityLabel={`Domain: ${row.domain}`}
                style={[type.headlineSm, { color: colors.onSurface }]}
              >
                {row.domain}
              </Text>
              <View style={styles.rowMeta}>
                <ToneChip label={row.mode} tone="neutral" testID={`registry-mode-${row.domain}`} />
                <ToneChip
                  label={row.stale ? 'Stale' : 'Fresh'}
                  tone={row.stale ? 'danger' : 'success'}
                  testID={`registry-stale-${row.domain}`}
                />
              </View>
              <DataRow
                label="Last import"
                value={row.last_import_at ?? 'Never'}
                testID={`registry-last-${row.domain}`}
              />
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  list: { gap: spacing.md },
  row: { gap: spacing.xs },
  rowMeta: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
