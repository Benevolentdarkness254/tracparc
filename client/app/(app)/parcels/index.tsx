// Parcels — one tab, two audiences (ANCHOR §8).
//
//   • sender / recipient — "My parcels": the parcels they sent or receive,
//     plus the registration form. A customer is often BOTH sides of the
//     courier (they send one parcel and receive another), so the list is
//     split into "Sent" and "To me" — the server matches on either phone.
//   • depot handler / vehicle crew — the staff list: the depot counter queue
//     or the crew's on-board load. A crew member never creates a parcel and
//     never browses the network's parcels.
import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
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
import { radius, spacing, type } from '../../../src/theme/tokens';
import type { ParcelStatus } from '../../../src/theme/tokens';
import { useMyParcels } from '../../../src/features/parcels/useMyParcels';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import StaffParcelsScreen from './staff';
import type { MyParcel } from '../../../src/lib/api/endpoints';

type Filter = 'all' | 'sent' | 'received';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'sent', label: 'Sent' },
  { key: 'received', label: 'To me' },
];

export default function Parcels() {
  const role = useAuthStore((s) => s.identity?.role);
  if (role === 'depot_handler' || role === 'vehicle_crew') return <StaffParcelsScreen />;
  return <MyParcels />;
}

function MyParcels() {
  const { colors } = useTheme();
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useMyParcels();
  const [filter, setFilter] = useState<Filter>('all');

  const parcels = data ?? [];
  const visible =
    filter === 'all'
      ? parcels
      : parcels.filter((p) => (filter === 'sent' ? p.my_role === 'sender' : p.my_role === 'recipient'));

  const renderRow = ({ item, index }: { item: MyParcel; index: number }) => (
    <Pressable
      testID={`my-parcel-row-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`Parcel ${item.code}, ${item.status}, your role ${item.my_role}`}
      onPress={() => router.push({ pathname: '/parcels/[code]', params: { code: item.code } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? colors.surfaceContainerLow : colors.card, borderBottomColor: colors.outlineVariant },
      ]}
    >
      <View style={styles.rowMain}>
        <Text testID={`my-parcel-code-${index}`} style={[type.labelMd, { color: colors.onSurface }]}>
          {item.code}
        </Text>
        {/* The counterpart names the group: a customer who is both sender and
            recipient reads "Sent to Njeri" here and "From Otieno" there. */}
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {item.my_role === 'sender'
            ? item.other_name
              ? `Sent to ${item.other_name}`
              : 'You sent this'
            : item.other_name
              ? `From ${item.other_name}`
              : 'You receive this'}
        </Text>
        {item.origin && item.destination ? (
          <Text testID={`my-parcel-route-${index}`} style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            {item.origin} → {item.destination}
          </Text>
        ) : null}
      </View>
      <StatusChip status={item.status as ParcelStatus} testID={`my-parcel-status-${index}`} />
    </Pressable>
  );

  return (
    <Screen
      title="My parcels"
      testID="my-parcels"
      scroll={false}
      right={
        <Pressable
          testID="parcels-register"
          accessibilityRole="button"
          accessibilityLabel="Register a parcel"
          onPress={() => router.push('/parcels/register')}
          style={({ pressed }) => [styles.addButton, { backgroundColor: pressed ? colors.inversePrimary : colors.primaryContainer }]}
        >
          <Text style={[type.labelMd, { color: colors.onPrimaryContainer }]}>New</Text>
        </Pressable>
      }
    >
      <View style={styles.filters} testID="my-parcels-filters">
        {FILTERS.map((f) => {
          const selected = filter === f.key;
          return (
            <Pressable
              key={f.key}
              testID={`my-parcels-filter-${f.key}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Show ${f.label} parcels`}
              onPress={() => setFilter(f.key)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: selected ? colors.primaryContainer : colors.surfaceContainerLow,
                  borderColor: selected ? colors.primary : colors.outlineVariant,
                },
              ]}
            >
              <Text style={[type.labelMd, { color: selected ? colors.onPrimaryContainer : colors.onSurfaceVariant }]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {isLoading ? (
        <LoadingState label="Loading parcels…" testID="my-parcels-loading" />
      ) : isError || !data ? (
        <ErrorState message="Could not load your parcels." onRetry={() => void refetch()} testID="my-parcels" />
      ) : parcels.length === 0 ? (
        <EmptyState
          title="No parcels yet"
          message="Parcels you send or receive will appear here."
          actionLabel="Register a parcel"
          onAction={() => router.push('/parcels/register')}
          testID="my-parcels-empty"
        />
      ) : visible.length === 0 ? (
        <EmptyState
          title={filter === 'sent' ? 'Nothing sent yet' : 'Nothing for you yet'}
          message={
            filter === 'sent'
              ? 'Parcels you send will appear here once you register one.'
              : 'Parcels sent to you will appear here.'
          }
          testID="my-parcels-filter-empty"
        />
      ) : (
        <FlashList
          data={visible}
          renderItem={renderRow}
          keyExtractor={(item) => item.code}
          style={styles.list}
          testID="my-parcels-list"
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
  rowMain: { flex: 1 },
  addButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.base,
  },
  filters: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.base,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
