// Packet S14 — conflict review queue. These are collisions from a prior dry-run
// or import, shown for human inspection only. Resolution happens in the SOURCE
// system; a clean re-import clears the queue. No merge/delete UI here.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useConflicts } from '../../../src/features/registry/useRegistry';
import { describeRow } from '../../../src/features/registry/describeRow';

export default function RegistryConflictsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useConflicts();

  return (
    <Screen title="Review queue" onBack={() => router.back()} testID="conflicts-screen">
      <Text
        accessibilityLabel="Resolve conflicts in the source system; a clean re-import clears this queue"
        style={[type.bodySm, { color: colors.onSurfaceVariant, marginBottom: spacing.md }]}
      >
        Resolve conflicts in the source system; a clean re-import clears this queue.
      </Text>

      {isLoading ? (
        <LoadingState label="Loading conflicts…" testID="conflicts-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load the conflict queue."
          onRetry={() => void refetch()}
          testID="conflicts"
        />
      ) : data.length === 0 ? (
        <EmptyState
          icon="check-circle-outline"
          title="No unresolved conflicts"
          message="Collisions from an import will appear here."
          testID="conflicts-empty"
        />
      ) : (
        <View style={styles.list}>
          {data.map((entry) => (
            <Card key={entry.domain} testID={`conflicts-entry-${entry.domain}`} style={styles.entry}>
              <Text style={[type.headlineSm, { color: colors.onSurface, marginBottom: spacing.sm }]}>
                {entry.domain}
              </Text>
              {entry.conflicts.map((c, i) => (
                <View
                  key={`${c.key}-${i}`}
                  testID={`conflict-row-${i}`}
                  accessibilityLabel={`Conflict: ${c.key}`}
                  style={[styles.row, { borderBottomColor: colors.outlineVariant }]}
                >
                  <Text style={[type.labelSm, { color: colors.onSurface }]}>{c.key}</Text>
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                    {`Existing: ${describeRow(c.existing)}`}
                  </Text>
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                    {`Incoming: ${describeRow(c.incoming)}`}
                  </Text>
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{c.reason}</Text>
                </View>
              ))}
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  entry: { gap: spacing.xs },
  row: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
