// Complaint queue — the staff side of ticket handling (ANCHOR §13 vi, §17 D7).
//
// Two audiences share this screen because the server scopes it by role:
//   • parcel ops manager — every ticket in the tenant; they delegate a ticket
//     to a depot handler from the ticket detail (the picker lists handlers).
//   • depot handler — only the tickets assigned to them, i.e. the ones they
//     are expected to resolve locally.
// Both audiences see who raised the ticket and how to reach them: the depot
// handler works the complaint locally, so the customer's contact is part of
// the ticket, not something they have to go and look up.
// The filter chips narrow what the server returns; they never widen it.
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
import { useComplaintQueue } from '../../../src/features/complaints/useComplaints';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import type { Complaint } from '../../../src/lib/api/endpoints';

// Complaint workflow states reuse the parcel status palette so light/dark keep
// the same semantics (open → assigned → responded → closed is forward-only).
const statusTone: Record<Complaint['status'], ParcelStatus> = {
  open: 'registered',
  assigned: 'with_vehicle',
  responded: 'in_transit',
  closed: 'delivered',
};

const FILTERS: { key: Complaint['status'] | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'responded', label: 'Responded' },
  { key: 'closed', label: 'Closed' },
];

function shortDate(iso: string): string {
  return iso ? iso.slice(0, 10) : '';
}

export default function ComplaintQueueScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const role = useAuthStore((s) => s.identity?.role);
  const isOps = role === 'parcel_ops_manager';
  const [status, setStatus] = React.useState<Complaint['status'] | ''>('');
  const { data, isLoading, isError, refetch } = useComplaintQueue(status || undefined);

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
        {item.raised_by_name ? (
          <Text testID={`complaint-row-${item.id}-raised-by`} style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            Raised by {item.raised_by_name}
            {item.raised_by_phone ? ` · ${item.raised_by_phone}` : ''}
          </Text>
        ) : null}
        {isOps && item.assigned_to_name ? (
          <Text testID={`complaint-row-${item.id}-assigned-to`} style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            Assigned to {item.assigned_to_name}
          </Text>
        ) : null}
        <Text testID={`complaint-row-${item.id}-date`} style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {shortDate(item.created_at)}
        </Text>
      </View>
      <StatusChip status={statusTone[item.status]} testID={`complaint-row-${item.id}-status`} />
    </Pressable>
  );

  return (
    <Screen
      title={isOps ? 'Complaint queue' : 'Assigned complaints'}
      testID="complaint-queue"
      scroll={false}
    >
      <View style={styles.filters}>
        {FILTERS.map((filter) => {
          const selected = status === filter.key;
          return (
            <Pressable
              key={filter.key || 'all'}
              testID={`complaint-filter-${filter.key || 'all'}`}
              accessibilityRole="button"
              accessibilityLabel={`Filter: ${filter.label}`}
              accessibilityState={{ selected }}
              onPress={() => setStatus(filter.key)}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.primary : colors.outlineVariant,
                  backgroundColor: selected ? colors.surfaceContainer : colors.card,
                },
              ]}
            >
              <Text style={[type.labelSm, { color: selected ? colors.primary : colors.onSurfaceVariant }]}>
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {isLoading ? (
        <LoadingState label="Loading complaints…" testID="complaint-queue-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load the complaint queue."
          onRetry={() => void refetch()}
          testID="complaint-queue-error"
        />
      ) : data.length === 0 ? (
        <EmptyState
          title="No open complaints"
          message={
            isOps
              ? 'Tickets raised by customers will appear here for delegation.'
              : 'Tickets delegated to you will appear here for resolution.'
          }
          testID="complaint-queue-empty"
        />
      ) : (
        <FlashList
          data={data}
          renderItem={renderRow}
          keyExtractor={(item) => String(item.id)}
          style={styles.list}
          testID="complaint-queue-list"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMain: { flex: 1, gap: spacing.xs },
});
