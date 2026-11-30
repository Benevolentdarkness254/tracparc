// Complaints — one tab, three audiences (ANCHOR §13 vi, §17 D7).
//
// Customers see the tickets they raised (GET /v1/my/complaints) and can raise a
// new one. The parcel ops manager and the depot handler get the staff queue:
// the manager overviews every ticket and delegates it, the handler works the
// tickets assigned to them. The role is read from the signed-in identity; the
// server scopes every read and write by the same role.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  Screen,
  StatusChip,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type, type ParcelStatus } from '../../../src/theme/tokens';
import { useMyComplaints } from '../../../src/features/complaints/useComplaints';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import ComplaintQueueScreen from './queue';
import type { Complaint } from '../../../src/lib/api/endpoints';

// Complaint workflow states reuse the parcel status palette so light/dark keep
// the same semantics (open → assigned → responded → closed is forward-only).
const statusTone: Record<Complaint['status'], ParcelStatus> = {
  open: 'registered',
  assigned: 'with_vehicle',
  responded: 'in_transit',
  closed: 'delivered',
};

function shortDate(iso: string): string {
  return iso ? iso.slice(0, 10) : '';
}

export default function Complaints() {
  const role = useAuthStore((s) => s.identity?.role);
  const isStaff = role === 'parcel_ops_manager' || role === 'depot_handler';
  return isStaff ? <ComplaintQueueScreen /> : <MyComplaints />;
}

function MyComplaints() {
  const { colors } = useTheme();
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useMyComplaints();

  const renderRow = ({ item }: { item: Complaint }) => (
    <Pressable
      testID={`complaint-row-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Ticket ${item.ticket}, parcel ${item.parcel_code}, ${item.issue_type}, ${item.status}`}
      onPress={() =>
        router.push({ pathname: '/complaints/[id]', params: { id: String(item.id) } })
      }
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.surfaceContainerLow : colors.card,
          borderBottomColor: colors.outlineVariant,
        },
      ]}
    >
      <View style={styles.rowMain}>
        <Text testID={`complaint-row-${item.id}-ticket`} style={[type.labelMd, { color: colors.onSurface }]}>
          {item.ticket}
        </Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {item.parcel_code} · {item.issue_type}
        </Text>
        <Text testID={`complaint-row-${item.id}-date`} style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {shortDate(item.created_at)}
        </Text>
      </View>
      <StatusChip status={statusTone[item.status]} testID={`complaint-row-${item.id}-status`} />
    </Pressable>
  );

  return (
    <Screen
      title="My complaints"
      testID="complaints"
      scroll={false}
      right={
        <Pressable
          testID="complaints-new"
          accessibilityRole="button"
          accessibilityLabel="Raise a complaint"
          onPress={() => router.push('/complaints/new')}
          style={({ pressed }) => [
            styles.newButton,
            { backgroundColor: pressed ? colors.inversePrimary : colors.primaryContainer },
          ]}
        >
          <Text style={[type.labelMd, { color: colors.onPrimaryContainer }]}>New</Text>
        </Pressable>
      }
    >
      {isLoading ? (
        <LoadingState label="Loading complaints…" testID="complaints-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load your complaints."
          onRetry={() => void refetch()}
          testID="complaints-error"
        />
      ) : data.length === 0 ? (
        <EmptyState
          title="No complaints yet"
          message="Tickets you raise about a parcel will appear here."
          actionLabel="Raise a complaint"
          onAction={() => router.push('/complaints/new')}
          testID="complaints-empty"
        />
      ) : (
        <FlashList
          data={data}
          renderItem={renderRow}
          keyExtractor={(item) => String(item.id)}
          style={styles.list}
          testID="complaints-list"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMain: { flex: 1, gap: spacing.xs },
  newButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.base,
  },
});
