// Packet S14 — append-only import history. Each row is a server-side audit
// record (domain, source, outcome, file metadata, digest, counts, timestamp);
// this screen never edits or deletes a row. File metadata is shown only — CSV
// upload belongs on the web desk, not here.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  Screen,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useImportReports } from '../../../src/features/registry/useRegistry';
import type { ImportReportRow } from '../../../src/lib/api/endpoints';

type Tone = 'neutral' | 'danger' | 'success';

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

const outcomeTone = (outcome: string): Tone =>
  outcome === 'applied' ? 'success' : outcome === 'conflict' || outcome === 'failed' ? 'danger' : 'neutral';

export default function RegistryHistoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useImportReports();
  // Newest first — the API returns a bounded page, but sort defensively so the
  // ordering guarantee does not depend on the server's row order.
  const rows = data
    ? [...data].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    : [];

  const renderRow = ({ item, index }: { item: ImportReportRow; index: number }) => (
    <View
      testID={`history-row-${item.id}`}
      accessibilityLabel={`${item.domain} import, ${item.outcome}, ${item.created_at}`}
      style={[
        styles.row,
        { backgroundColor: colors.card, borderBottomColor: colors.outlineVariant },
      ]}
    >
      <View style={styles.rowHead}>
        <Text style={[type.headlineSm, { color: colors.onSurface }]}>{item.domain}</Text>
        <ToneChip
          label={item.outcome}
          tone={outcomeTone(item.outcome)}
          testID={`history-outcome-${item.id}`}
        />
      </View>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{`Source: ${item.source}`}</Text>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{`File: ${item.file_name || '—'}`}</Text>
      <Text
        testID={`history-digest-${item.id}`}
        accessibilityLabel={`SHA256: ${item.file_sha256}`}
        style={[type.bodySm, { color: colors.onSurfaceVariant }]}
      >
        {`SHA256: ${item.file_sha256.slice(0, 12)}`}
      </Text>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
        {`new ${item.counts?.new ?? 0} · updated ${item.counts?.updated ?? 0} · conflict ${item.counts?.conflict ?? 0} · unchanged ${item.counts?.unchanged ?? 0}`}
      </Text>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{item.created_at}</Text>
    </View>
  );

  return (
    <Screen title="Import history" onBack={() => router.back()} testID="history-screen" scroll={false}>
      {isLoading ? (
        <LoadingState label="Loading import history…" testID="history-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load import history."
          onRetry={() => void refetch()}
          testID="history"
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No imports yet"
          message="Completed imports will be listed here."
          testID="history-empty"
        />
      ) : (
        <FlashList
          data={rows}
          renderItem={renderRow}
          keyExtractor={(item) => String(item.id)}
          style={styles.list}
          testID="history-list"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: {
    gap: spacing.xs,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chip: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
