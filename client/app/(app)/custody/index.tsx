// Capture landing — the entry point of the custody capture flow.
//
// The capture form itself lives at /custody/[code]: a parcel code is addressed,
// never a free-text event. This screen gives staff two ways in:
//   • tap a parcel from their scope (the crew's on-board load, the depot's
//     counter queue) — the code→id mapping is already cached by the list;
//   • type a code off a label — the parcel is looked up once so the capture
//     can address it offline afterwards.
// The lookup is the only network call here; the capture itself is queued on
// the device by /custody/[code] and survives a dead connection.
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  FormField,
  PrimaryButton,
  StatusChip,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type, type ParcelStatus } from '../../../src/theme/tokens';
import { useDepotParcels, useVehicleParcels } from '../../../src/features/parcels/useStaffParcels';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { rememberParcel } from '../../../src/lib/custody/capture';
import type { StaffParcel } from '../../../src/lib/api/endpoints';

export default function CustodyLanding() {
  const { colors } = useTheme();
  const router = useRouter();
  const role = useAuthStore((s) => s.identity?.role);
  const isStaff = role === 'depot_handler' || role === 'vehicle_crew' || role === 'parcel_ops_manager';
  const isCrew = role === 'vehicle_crew';

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  const vehicle = useVehicleParcels(isStaff && isCrew);
  const depot = useDepotParcels(isStaff && !isCrew);
  const query = isCrew ? vehicle : depot;
  const parcels: StaffParcel[] = isCrew ? vehicle.data?.parcels ?? [] : depot.data ?? [];

  async function openByCode() {
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Enter the parcel code from the label.');
      return;
    }
    setLooking(true);
    setError(null);
    try {
      const parcel = await endpoints.getParcel(trimmed);
      rememberParcel(parcel.id, parcel.code);
      router.push({ pathname: '/custody/[code]', params: { code: parcel.code } });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLooking(false);
    }
  }

  if (!isStaff) {
    return (
      <Screen title="Capture" testID="custody-landing">
        <EmptyState
          title="Staff only"
          message="Custody capture is for depot staff and vehicle crew."
          testID="custody-landing-forbidden"
        />
      </Screen>
    );
  }

  const renderRow = (item: StaffParcel) => (
    <Pressable
      key={item.id}
      testID={`capture-parcel-row-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Capture custody for parcel ${item.code}`}
      onPress={() => router.push({ pathname: '/custody/[code]', params: { code: item.code } })}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.surfaceContainerLow : colors.card,
          borderBottomColor: colors.outlineVariant,
        },
      ]}
    >
      <View style={styles.rowMain}>
        <Text testID={`capture-parcel-code-${item.id}`} style={[type.labelMd, { color: colors.onSurface }]}>
          {item.code}
        </Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {item.last_event || 'no events yet'}
        </Text>
      </View>
      <StatusChip status={item.status as ParcelStatus} testID={`capture-parcel-status-${item.id}`} />
    </Pressable>
  );

  return (
    <Screen title="Capture" testID="custody-landing">
      <FormField
        label="Parcel code"
        value={code}
        onChangeText={setCode}
        placeholder="TP-XXXXXXXX"
        autoCapitalize="characters"
        testID="capture-code"
      />
      <View style={styles.lookup}>
        <PrimaryButton
          title="Open capture"
          onPress={() => void openByCode()}
          loading={looking}
          disabled={looking}
          fullWidth
          testID="capture-open"
        />
      </View>
      {error ? (
        <Text testID="capture-error" style={[type.bodySm, { color: colors.error }]}>
          {error}
        </Text>
      ) : null}
      <Text style={[type.headlineSm, { color: colors.onSurface, marginTop: spacing.lg, marginBottom: spacing.sm }]}>
        {isCrew ? 'On board' : 'At the depot'}
      </Text>
      {isCrew && vehicle.data && vehicle.data.vehicle_id == null ? (
        // A crew member with no truck has no load: the roster, not the day's
        // work, decides which vehicle they drive (D12).
        <Text testID="capture-landing-no-vehicle" style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          You have no vehicle assigned — ask the depot to put you on a truck. Until then there is no load to
          work on.
        </Text>
      ) : null}
      {query.isLoading ? (
        <LoadingState label="Loading parcels…" testID="capture-landing-loading" />
      ) : query.isError ? (
        <ErrorState
          message="Could not load the parcel list."
          onRetry={() => void query.refetch()}
          testID="capture-landing-error"
        />
      ) : parcels.length === 0 ? (
        <EmptyState
          title="Nothing to capture"
          message={
            isCrew
              ? vehicle.data?.vehicle_id == null
                ? 'You are not on a vehicle yet, so there is no load to work on. You can still type a parcel code.'
                : 'Parcels handed to your vehicle appear here. You can also type a parcel code.'
              : 'Parcels at the counter or arrived for release appear here. You can also type a parcel code.'
          }
          testID="capture-landing-empty"
        />
      ) : (
        <View testID="capture-landing-list" style={styles.list}>
          {parcels.map(renderRow)}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lookup: { marginTop: spacing.md, marginBottom: spacing.md },
  list: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.base,
  },
  rowMain: { flex: 1, gap: spacing.xs },
});
