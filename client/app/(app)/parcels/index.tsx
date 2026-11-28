// My parcels — list of parcels where the caller is sender or recipient.
import React from 'react';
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
import type { MyParcel } from '../../../src/lib/api/endpoints';

export default function MyParcels() {
  const { colors } = useTheme();
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useMyParcels();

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
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {item.my_role === 'sender' ? 'You sent this' : 'You receive this'}
        </Text>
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
      {isLoading ? (
        <LoadingState label="Loading parcels…" testID="my-parcels-loading" />
      ) : isError || !data ? (
        <ErrorState message="Could not load your parcels." onRetry={() => void refetch()} testID="my-parcels" />
      ) : data.length === 0 ? (
        <EmptyState
          title="No parcels yet"
          message="Parcels you send or receive will appear here."
          actionLabel="Register a parcel"
          onAction={() => router.push('/parcels/register')}
          testID="my-parcels-empty"
        />
      ) : (
        <FlashList
          data={data}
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
});
