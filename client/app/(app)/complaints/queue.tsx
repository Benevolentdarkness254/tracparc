// Complaint queue — the staff side (ANCHOR §13 vi, §17 D7): the ops manager sees
// every ticket, a depot handler only theirs. Filter chips narrow the server's
// result; they never widen it.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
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
import { useComplaintQueue } from '../../../src/features/complaints/useComplaints';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import type { Complaint } from '../../../src/lib/api/endpoints';

// Workflow states reuse the parcel palette (open → assigned → responded → closed).
const statusLabel: Record<Complaint['status'], string> = {
  open: 'Open',
  assigned: 'Assigned',
  responded: 'Responded',
  closed: 'Closed',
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
      <View
        testID={`complaint-row-${item.id}-status`}
        style={{
          paddingHorizontal: spacing.sm,
          paddingVertical: 4,
          borderRadius: radius.base,
          backgroundColor: colors.secondaryContainer,
        }}
      >
        <Text style={[type.labelSm, { color: colors.onSecondaryContainer }]}>
          {statusLabel[item.status]}
        </Text>
      </View>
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
