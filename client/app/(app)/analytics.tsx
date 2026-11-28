// Packet S12 — ANALYTICS (ops + observer, read-only). Contract: GET /v1/analytics
// (api.md §8). Every value here is a server-side aggregate; this screen never
// mutates custody/complaints/config and has no date-range filter or charts lib.
// The role gate mirrors the server's 403 (only ops managers + observers), so a
// forbidden role sees a locked state instead of an unauthorised request.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  Screen,
  Card,
  DataRow,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  type Column,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { useAnalytics } from '../../src/features/analytics/useAnalytics';
import { useAuthStore } from '../../src/lib/auth/authStore';
import type { Analytics } from '../../src/lib/api/endpoints';

// Rates arrive as 0..1 fractions from the API; charges are already in KES.
const formatKes = (value: number) => `KES ${value}`;
const formatPct = (value: number) => `${Math.round(value * 100)}%`;

type TileKey = keyof Analytics['tiles'];

const TILES: Array<{
  key: TileKey;
  label: string;
  format: (tiles: Analytics['tiles']) => string;
}> = [
  { key: 'parcels_total', label: 'Parcels (all time)', format: (t) => String(t.parcels_total) },
  { key: 'parcels_7d', label: 'Parcels (7 days)', format: (t) => String(t.parcels_7d) },
  { key: 'charges_7d_kes', label: 'Charges (7 days)', format: (t) => formatKes(t.charges_7d_kes) },
  {
    key: 'payment_confirmed_rate',
    label: 'Payment confirmed',
    format: (t) => formatPct(t.payment_confirmed_rate),
  },
  { key: 'open_complaints', label: 'Open complaints', format: (t) => String(t.open_complaints) },
];

function BreakdownTable({
  title,
  testID,
  data,
}: {
  title: string;
  testID: string;
  data: Record<string, number>;
}) {
  const { colors } = useTheme();
  const rows = Object.keys(data)
    .sort()
    .map((key) => ({ key, count: data[key] ?? 0 }));
  const columns: Column<{ key: string; count: number }>[] = [
    {
      key: 'category',
      header: 'Category',
      render: (row) => <Text style={[type.bodyMd, { color: colors.onSurface }]}>{row.key}</Text>,
    },
    {
      key: 'count',
      header: 'Count',
      render: (row) => (
        <Text style={[type.labelMd, { color: colors.onSurface }]}>{String(row.count)}</Text>
      ),
    },
  ];
  return (
    <View style={styles.section}>
      <Text
        accessibilityLabel={title}
        style={[type.headlineSm, { color: colors.onSurface, marginBottom: spacing.sm }]}
      >
        {title}
      </Text>
      <DataTable columns={columns} data={rows} rowKey={(row) => row.key} testID={testID} />
    </View>
  );
}

function VolumeTable({ data }: { data: Analytics['volume_by_destination'] }) {
  const { colors } = useTheme();
  const columns: Column<{ destination: string; parcels: number }>[] = [
    {
      key: 'destination',
      header: 'Destination',
      render: (row) => (
        <Text style={[type.bodyMd, { color: colors.onSurface }]}>{row.destination}</Text>
      ),
    },
    {
      key: 'parcels',
      header: 'Parcels',
      render: (row) => (
        <Text style={[type.labelMd, { color: colors.onSurface }]}>{String(row.parcels)}</Text>
      ),
    },
  ];
  return (
    <View testID="analytics-volume" style={styles.section}>
      <Text
        accessibilityLabel="Volume by destination"
        style={[type.headlineSm, { color: colors.onSurface, marginBottom: spacing.sm }]}
      >
        Volume by destination
      </Text>
      {data.length === 0 ? (
        <EmptyState title="No volume data" testID="analytics-volume-empty" />
      ) : (
        <DataTable
          columns={columns}
          data={data}
          rowKey={(row) => `${row.destination}-${row.parcels}`}
          testID="analytics-volume-table"
        />
      )}
    </View>
  );
}

function AnalyticsDashboard() {
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useAnalytics();

  if (isLoading) {
    return (
      <Screen title="Analytics" testID="analytics-screen">
        <LoadingState label="Loading analytics…" testID="analytics-loading" />
      </Screen>
    );
  }

  if (isError || !data) {
    // testID="analytics" makes ErrorState derive the required `analytics-retry` testID.
    return (
      <Screen title="Analytics" testID="analytics-screen">
        <ErrorState
          title="Analytics unavailable"
          message="Could not load analytics."
          onRetry={() => void refetch()}
          testID="analytics"
        />
      </Screen>
    );
  }

  return (
    <Screen title="Analytics" testID="analytics-screen">
      <View style={styles.tileGrid}>
        {TILES.map(({ key, label, format }) => {
          const value = format(data.tiles);
          return (
            <Card key={key} testID={`analytics-tile-${key}`} style={styles.tile}>
              <View accessibilityLabel={`${label}: ${value}`}>
                <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>{label}</Text>
                <Text style={[type.headlineSm, { color: colors.onSurface }]}>{value}</Text>
              </View>
            </Card>
          );
        })}
      </View>

      <BreakdownTable
        title="Complaints by status"
        testID="analytics-breakdown-complaints_by_status"
        data={data.complaints_by_status}
      />
      <BreakdownTable
        title="Complaints by issue"
        testID="analytics-breakdown-complaints_by_issue"
        data={data.complaints_by_issue}
      />
      <BreakdownTable
        title="Tier distribution"
        testID="analytics-breakdown-tier_distribution"
        data={data.tier_distribution}
      />

      <View style={styles.section}>
        <Text
          accessibilityLabel="Service metrics"
          style={[type.headlineSm, { color: colors.onSurface, marginBottom: spacing.sm }]}
        >
          Service metrics
        </Text>
        <Card style={styles.metricsCard}>
          <DataRow
            testID="analytics-stat-avg_resolution_hours"
            label="Average resolution time"
            value={`${data.avg_resolution_hours} hours`}
          />
          <DataRow
            testID="analytics-stat-repeat_customer_rate"
            label="Repeat customer rate"
            value={formatPct(data.repeat_customer_rate)}
          />
        </Card>
      </View>

      <VolumeTable data={data.volume_by_destination} />
    </Screen>
  );
}

export default function AnalyticsScreen() {
  const role = useAuthStore((s) => s.identity?.role);
  const allowed = role === 'parcel_ops_manager' || role === 'observer';

  if (!allowed) {
    return (
      <Screen title="Analytics" testID="analytics-screen">
        <EmptyState
          title="Restricted"
          message="Only ops managers and observers can view analytics."
          icon="lock-outline"
          testID="analytics-forbidden"
        />
      </Screen>
    );
  }

  return <AnalyticsDashboard />;
}

const styles = StyleSheet.create({
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  tile: { flexBasis: '45%', flexGrow: 1, minWidth: 140 },
  section: { marginBottom: spacing.lg },
  metricsCard: { paddingVertical: spacing.xs },
});
