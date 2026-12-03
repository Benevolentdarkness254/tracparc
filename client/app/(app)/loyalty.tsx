// Packet S09 — customer rewards view. Contract: GET /v1/my/loyalty (api.md §7).
// Display-only: tiers count DELIVERED PARCELS, not kg, so there is no weight
// anywhere on this screen. Points ledger is append-only server data.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import {
  Screen,
  Card,
  DataRow,
  ProgressBar,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../src/theme/tokens';
import { useLoyalty } from '../../src/features/loyalty/useLoyalty';
import type { LoyaltyEntry } from '../../src/lib/api/endpoints';

export default function LoyaltyScreen() {
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useLoyalty();
  // The server contract is an array, but a ledger with no rows used to be
  // serialised as null; treating it as empty keeps the screen from crashing
  // on that boundary (and on any older API build).
  const entries = data?.entries ?? [];

  const renderRow = ({ item, index }: { item: LoyaltyEntry; index: number }) => {
    const signed = `${item.delta > 0 ? '+' : ''}${item.delta}`;
    return (
      <View
        testID={`loyalty-entry-${index}`}
        accessibilityLabel={`${signed} points, ${item.reason}, ${item.created_at}`}
        style={[
          styles.row,
          { backgroundColor: colors.card, borderBottomColor: colors.outlineVariant },
        ]}
      >
        <Text style={[type.labelMd, styles.delta, { color: colors.primary }]}>{signed}</Text>
        <View style={styles.entryBody}>
          <Text style={[type.bodyMd, { color: colors.onSurface }]}>{item.reason}</Text>
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{item.created_at}</Text>
        </View>
      </View>
    );
  };

  return (
    <Screen title="Loyalty" testID="loyalty-screen" scroll={false}>
      {isLoading ? (
        <LoadingState label="Loading rewards…" testID="loyalty-loading" />
      ) : isError || !data ? (
        // testID="loyalty" makes ErrorState derive the required `loyalty-retry` testID.
        <ErrorState
          message="Could not load rewards."
          onRetry={() => void refetch()}
          testID="loyalty"
        />
      ) : (
        <View style={styles.content}>
          <Card testID="loyalty-points">
            <View style={styles.pointsRow}>
              <Text style={[type.headlineLg, { color: colors.onSurface }]}>
                {`${data.points} points`}
              </Text>
              <View
                accessibilityLabel={`Tier: ${data.tier}`}
                style={[styles.chip, { backgroundColor: colors.primaryContainer }]}
              >
                <Text style={[type.labelSm, { color: colors.onPrimaryContainer }]}>{data.tier}</Text>
              </View>
            </View>
            <DataRow
              label="Discount"
              value={`${data.discount_pct}% discount`}
              testID="loyalty-discount"
            />
          </Card>
          {data.accounts && data.accounts.length > 1 ? (
            <Card testID="loyalty-accounts">
              <Text style={[type.labelMd, { color: colors.onSurface }]}>Per SACCO</Text>
              {data.accounts.map((account) => (
                <DataRow
                  key={account.sacco_id}
                  label={account.sacco_name}
                  value={`${account.points} points · ${account.tier}`}
                  testID={`loyalty-account-${account.sacco_id}`}
                />
              ))}
            </Card>
          ) : null}
          {data.next_tier ? (
            <ProgressBar
              progress={
                data.next_tier.min_parcels > 0
                  ? data.delivered_parcels_90d / data.next_tier.min_parcels
                  : 0
              }
              label={`${data.next_tier.parcels_to_go} parcels to go`}
              testID="loyalty-progress"
            />
          ) : null}
          {entries.length === 0 ? (
            <EmptyState
              title="No points activity yet"
              message="Points from delivered parcels will appear here."
              testID="loyalty-ledger-empty"
            />
          ) : (
            <FlashList
              data={entries}
              renderItem={renderRow}
              keyExtractor={(item, index) => `${item.created_at}-${index}`}
              style={styles.list}
              testID="loyalty-ledger"
            />
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: spacing.md },
  pointsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  delta: { minWidth: 36 },
  entryBody: { flex: 1, gap: spacing.xs },
});
