// Customer 360 view: figures come from the CRM read contract; the tier/points
// ledger is append-only server data, never edited here.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Screen,
  Card,
  DataRow,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../../src/components';
import { useTheme } from '../../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../../src/theme/tokens';
import { useAuthStore } from '../../../../src/lib/auth/authStore';
import { formatDateTime } from '../../../../src/lib/format/datetime';
import { CRM_OPS_ROLE, useCrmCustomer } from '../../../../src/features/crm/useCrm';

interface RecentParcel {
  code: string;
  status: string;
  created_at: string;
}

export default function CrmCustomerScreen() {
  const { phone = '' } = useLocalSearchParams<{ phone: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const isOps = role === CRM_OPS_ROLE;
  // Non-ops roles get no request at all (an empty phone keeps the query disabled).
  const { data, isLoading, isError, refetch } = useCrmCustomer(isOps ? String(phone) : '');

  if (!isOps) {
    return (
      <Screen title="Customer" onBack={() => router.back()} testID="crm-customer">
        <EmptyState
          icon="lock-outline"
          title="Ops managers only"
          message="Customer profiles are available to ops managers."
          testID="crm-forbidden"
        />
      </Screen>
    );
  }

  const renderRow = ({ item, index }: { item: RecentParcel; index: number }) => (
    <View
      testID={`crm-recent-row-${index}`}
      accessibilityLabel={`${item.code}, ${item.status}, ${formatDateTime(item.created_at)}`}
      style={[
        styles.row,
        { backgroundColor: colors.card, borderBottomColor: colors.outlineVariant },
      ]}
    >
      <Text style={[type.labelMd, { color: colors.onSurface }]}>{item.code}</Text>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{item.status}</Text>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{formatDateTime(item.created_at)}</Text>
    </View>
  );

  return (
    <Screen
      title={String(phone)}
      onBack={() => router.back()}
      testID="crm-customer"
      scroll={false}
    >
      {isLoading ? (
        <LoadingState label="Loading customer…" testID="crm-customer-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load customer."
          onRetry={() => void refetch()}
          testID="crm-customer"
        />
      ) : (
        <View style={styles.content}>
          <Card testID="crm-customer-stats">
            <DataRow label="Name" value={data.customer.name} testID="crm-customer-name" />
            <DataRow label="Phone" value={data.customer.phone} testID="crm-customer-phone" />
            <DataRow label="Role" value={data.customer.role} testID="crm-customer-role" />
            <DataRow
              label="Total parcels"
              value={String(data.parcels.total)}
              testID="crm-customer-total"
            />
            <DataRow
              label="Delivered (90d)"
              value={String(data.parcels.delivered_90d)}
              testID="crm-customer-delivered"
            />
            <DataRow
              label="Points"
              value={String(data.loyalty.points)}
              testID="crm-customer-points"
            />
            <DataRow label="Tier" value={data.loyalty.tier} testID="crm-customer-tier" />
          </Card>
          <Text style={[type.headlineSm, { color: colors.onSurface }]}>Recent parcels</Text>
          {data.parcels.recent.length === 0 ? (
            <EmptyState
              title="No recent parcels"
              message="Parcels booked by this customer will appear here."
              testID="crm-customer-recent-empty"
            />
          ) : (
            <FlashList
              data={data.parcels.recent}
              renderItem={renderRow}
              keyExtractor={(item, index) => `${item.code}-${index}`}
              style={styles.list}
              testID="crm-customer-recent"
            />
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: spacing.md },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
