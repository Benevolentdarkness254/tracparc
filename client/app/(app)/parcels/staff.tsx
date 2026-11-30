// Staff parcels — the depot counter queue and the crew's on-board load.
//
// One screen, two audiences, because the role decides the scope (ANCHOR §8):
//   • vehicle crew — the parcels on the vehicle they drive. They hand parcels
//     over and record the journey; they never create a parcel.
//   • depot handler — the parcels waiting at the counter (price, payment, ID
//     still to do) and the ones that arrived waiting for the owner's release
//     code. They register new parcels.
// The server scopes both lists; this screen never widens them.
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
  SecondaryButton,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type, type ParcelStatus } from '../../../src/theme/tokens';
import { useDepotParcels, useVehicleParcels } from '../../../src/features/parcels/useStaffParcels';
import { useVehiclePosition } from '../../../src/features/track/useVehiclePosition';
import { useSyncStore } from '../../../src/lib/sync/syncService';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import type { StaffParcel } from '../../../src/lib/api/endpoints';

export default function StaffParcelsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const role = useAuthStore((s) => s.identity?.role);
  const isCrew = role === 'vehicle_crew';
  // Loading a vehicle is the depot counter's hand-over, so the crew never
  // sees the action that dispatches parcels onto a vehicle.
  const isDepot = role === 'depot_handler' || role === 'parcel_ops_manager';

  // One hook per audience, both mounted: the disabled one never fires.
  const vehicle = useVehicleParcels(isCrew);
  const depot = useDepotParcels(!isCrew);
  const query = isCrew ? vehicle : depot;
  const parcels: StaffParcel[] = isCrew ? vehicle.data?.parcels ?? [] : depot.data ?? [];

  const renderRow = ({ item }: { item: StaffParcel }) => (
    <Pressable
      testID={`staff-parcel-row-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Parcel ${item.code}, ${item.status}`}
      onPress={() => router.push({ pathname: '/parcels/[code]', params: { code: item.code } })}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.surfaceContainerLow : colors.card,
          borderBottomColor: colors.outlineVariant,
        },
      ]}
    >
      <View style={styles.rowMain}>
        <Text testID={`staff-parcel-code-${item.id}`} style={[type.labelMd, { color: colors.onSurface }]}>
          {item.code}
        </Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {item.last_event || 'no events yet'}
        </Text>
        {item.vehicle_id ? (
          <Text testID={`staff-parcel-vehicle-${item.id}`} style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            Vehicle #{item.vehicle_id}
          </Text>
        ) : null}
      </View>
      <StatusChip status={item.status as ParcelStatus} testID={`staff-parcel-status-${item.id}`} />
    </Pressable>
  );

  const title = isCrew ? 'On board' : 'Depot parcels';
  const emptyTitle = isCrew ? 'Nothing on board' : 'No parcels at the depot';
  const emptyMessage = isCrew
    ? 'Parcels handed to your vehicle by depot staff appear here.'
    : 'Parcels waiting at the counter or arrived for release appear here.';
  // The roster decides which vehicle a crew member drives (ANCHOR D12): with no
  // truck there is no load to work on, and the reason is the depot's to fix.
  const noVehicle = isCrew && vehicle.data != null && vehicle.data.vehicle_id == null;

  // The crew's own position feeds the tracking map. The fix is queued on the
  // device (offline-first) and flushed by the sync run that follows it.
  const position = useVehiclePosition(isCrew ? vehicle.data?.vehicle_id : null);
  const runSync = useSyncStore((s) => s.run);

  async function sharePosition() {
    const saved = await position.share();
    if (saved) void runSync();
  }

  return (
    <Screen
      title={title}
      testID="staff-parcels"
      scroll={false}
      right={
        isCrew ? undefined : (
          <Pressable
            testID="staff-parcels-new"
            accessibilityRole="button"
            accessibilityLabel="Register a parcel"
            onPress={() => router.push('/parcels/register')}
            style={({ pressed }) => [
              styles.addButton,
              { backgroundColor: pressed ? colors.inversePrimary : colors.primaryContainer },
            ]}
          >
            <Text style={[type.labelMd, { color: colors.onPrimaryContainer }]}>New</Text>
          </Pressable>
        )
      }
    >
      {isDepot ? (
        <View style={styles.manifestAction}>
          <SecondaryButton
            title="Load vehicle"
            onPress={() => router.push('/parcels/manifest')}
            fullWidth
            testID="staff-parcels-manifest"
          />
        </View>
      ) : null}
      {isCrew && vehicle.data?.vehicle_id != null ? (
        <View style={styles.manifestAction}>
          <SecondaryButton
            title="Share my position"
            onPress={() => void sharePosition()}
            fullWidth
            disabled={position.state === 'sharing'}
            testID="staff-parcels-share-position"
          />
          {position.message ? (
            <Text
              testID="staff-parcels-position-message"
              style={[type.bodySm, { color: colors.onSurfaceVariant, marginTop: spacing.xs }]}
            >
              {position.message}
            </Text>
          ) : null}
        </View>
      ) : null}
      {noVehicle ? (
        <Text
          testID="staff-parcels-no-vehicle"
          style={[type.bodySm, { color: colors.onSurfaceVariant, marginBottom: spacing.md }]}
        >
          You have no vehicle assigned — ask the depot to put you on a truck. Until then there is no load to work
          on.
        </Text>
      ) : null}
      {query.isLoading ? (
        <LoadingState label="Loading parcels…" testID="staff-parcels-loading" />
      ) : query.isError ? (
        <ErrorState
          message="Could not load the parcel list."
          onRetry={() => void query.refetch()}
          testID="staff-parcels-error"
        />
      ) : parcels.length === 0 ? (
        <EmptyState title={emptyTitle} message={emptyMessage} testID="staff-parcels-empty" />
      ) : (
        <FlashList
          data={parcels}
          renderItem={renderRow}
          keyExtractor={(item) => String(item.id)}
          style={styles.list}
          testID="staff-parcels-list"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  manifestAction: { marginBottom: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMain: { flex: 1, gap: spacing.xs },
  addButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.base,
  },
});
