// Load vehicle — the depot counter hands parcels over to a vehicle.
//
// Dispatching is the depot's hand-over: the parcel physically leaves the
// counter here, so only depot staff may originate `dispatched` (the crew
// records the journey instead). The server's state machine accepts a dispatch
// only after the parcel's ID was issued, so a parcel that has not reached
// `id_issued` is listed but not selectable — the client never offers an event
// the API would refuse.
//
// Every dispatch is queued on the device through captureCustody() (outbox),
// so a load survives a dead connection; nothing here writes to the server
// directly.
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Screen,
  SelectField,
  FormField,
  PrimaryButton,
  EmptyState,
  ErrorState,
  LoadingState,
  type SelectOption,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useDepotParcels } from '../../../src/features/parcels/useStaffParcels';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { captureCustody } from '../../../src/lib/custody/capture';
import type { StaffParcel, VehicleManifestParcel } from '../../../src/lib/api/endpoints';

export default function ManifestScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const role = useAuthStore((s) => s.identity?.role);
  const isStaff = role === 'depot_handler' || role === 'parcel_ops_manager';

  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [depot, setDepot] = useState<string | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const vehiclesQuery = useQuery({
    queryKey: ['registry-vehicles-dispatch'],
    queryFn: endpoints.getVehicles,
    enabled: isStaff,
  });
  const depotsQuery = useQuery({
    queryKey: ['registry-depots'],
    queryFn: endpoints.getDepots,
    enabled: isStaff,
  });
  // The on-board load is derived from the custody log by the server.
  const manifestQuery = useQuery({
    queryKey: ['vehicle-manifest', vehicleId],
    queryFn: () => endpoints.getVehicleManifest(Number(vehicleId)),
    enabled: isStaff && !!vehicleId,
  });
  // The depot queue also caches each parcel's id, so a dispatch can be queued
  // offline against a parcel the handler never scanned.
  const depotParcelsQuery = useDepotParcels(isStaff);

  const vehicleOptions: SelectOption[] = (vehiclesQuery.data ?? []).map((v) => ({
    value: String(v.id ?? ''),
    label:
      [v.plate, v.capacity_kg ? `${v.capacity_kg} kg` : ''].filter(Boolean).join(' · ') ||
      `Vehicle ${v.id}`,
  }));
  const depotOptions: SelectOption[] = (depotsQuery.data ?? []).map((d) => ({
    value: d.name ?? '',
    label: d.name ?? '',
  }));

  const depotParcels: StaffParcel[] = depotParcelsQuery.data ?? [];
  const onBoard: VehicleManifestParcel[] = manifestQuery.data?.parcels ?? [];
  const selectedParcels = depotParcels.filter((p) => picked.includes(p.id));
  const canDispatch = !!vehicleId && !!depot && selectedParcels.length > 0 && !saving;

  function toggle(id: number) {
    setPicked((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  }

  async function dispatch() {
    if (!vehicleId || !depot || selectedParcels.length === 0) return;
    setSaving(true);
    setError(null);
    setSaved(null);
    const failures: string[] = [];
    let queued = 0;
    for (const parcel of selectedParcels) {
      try {
        await captureCustody({
          parcelCode: parcel.code,
          eventType: 'dispatched',
          payload: { vehicle_id: Number(vehicleId), depot },
        });
        queued += 1;
      } catch (err) {
        failures.push(`${parcel.code}: ${apiErrorMessage(err)}`);
      }
    }
    setSaving(false);
    if (failures.length > 0) setError(failures.join(' · '));
    if (queued > 0) {
      setSaved(`${queued} parcels saved on device`);
      setPicked([]);
    }
  }

  if (!isStaff) {
    return (
      <Screen title="Load vehicle" testID="manifest">
        <EmptyState
          title="Depot staff only"
          message="Loading a vehicle is done by the depot counter."
          testID="manifest-forbidden"
        />
      </Screen>
    );
  }

  const loading = vehiclesQuery.isLoading || depotsQuery.isLoading || depotParcelsQuery.isLoading;

  const renderOnBoardRow = (parcel: VehicleManifestParcel) => (
    <View key={parcel.id} testID={`manifest-onboard-row-${parcel.id}`} style={styles.row}>
      <View style={styles.rowMain}>
        <Text
          testID={`manifest-onboard-code-${parcel.id}`}
          style={[type.labelMd, { color: colors.onSurface }]}
        >
          {parcel.code}
        </Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {parcel.last_handoff_depot ?? 'No handoff recorded'}
        </Text>
      </View>
    </View>
  );

  const renderDepotRow = (parcel: StaffParcel) => {
    // The server allows `dispatched` only after the ID was issued; anything
    // earlier is still waiting for price, payment or the ID at the counter.
    const ready = parcel.last_event === 'id_issued';
    const isPicked = picked.includes(parcel.id);
    return (
      <View key={parcel.id} testID={`manifest-depot-row-${parcel.id}`} style={styles.row}>
        <View style={styles.rowMain}>
          <Text
            testID={`manifest-depot-code-${parcel.id}`}
            style={[type.labelMd, { color: colors.onSurface }]}
          >
            {parcel.code}
          </Text>
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            {parcel.last_event || 'no events yet'}
          </Text>
          {ready ? null : (
            <Text
              testID={`manifest-depot-note-${parcel.id}`}
              style={[type.bodySm, { color: colors.onSurfaceVariant }]}
            >
              Not ready — finish price, payment and ID first
            </Text>
          )}
        </View>
        {ready ? (
          <Pressable
            testID={`manifest-pick-${parcel.id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isPicked }}
            accessibilityLabel={`${isPicked ? 'Unpick' : 'Pick'} parcel ${parcel.code}`}
            onPress={() => toggle(parcel.id)}
            style={[
              styles.pick,
              {
                borderColor: isPicked ? colors.primary : colors.outlineVariant,
                backgroundColor: isPicked ? colors.primaryContainer : colors.card,
              },
            ]}
          >
            <Text
              style={[
                type.labelSm,
                { color: isPicked ? colors.onPrimaryContainer : colors.onSurfaceVariant },
              ]}
            >
              {isPicked ? 'Picked' : 'Pick'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <Screen title="Load vehicle" onBack={() => router.back()} testID="manifest">
      {loading ? (
        <LoadingState label="Loading the depot…" testID="manifest-loading" />
      ) : (
        <View style={styles.body}>
          <SelectField
            label="Vehicle"
            value={vehicleId}
            options={vehicleOptions}
            onSelect={(v) => {
              setVehicleId(v);
              setPicked([]);
            }}
            placeholder="Select a vehicle…"
            testID="manifest-vehicle"
          />
          {depotOptions.length > 0 ? (
            <SelectField
              label="Origin depot"
              value={depot}
              options={depotOptions}
              onSelect={setDepot}
              placeholder="Select a depot…"
              testID="manifest-depot"
            />
          ) : (
            // No depot registry yet: the server accepts any depot name while
            // the registry is empty, so the counter keeps working.
            <FormField
              label="Origin depot"
              value={depot ?? ''}
              onChangeText={setDepot}
              placeholder="Nairobi"
              testID="manifest-depot"
            />
          )}

          <Text style={[type.headlineSm, { color: colors.onSurface, marginTop: spacing.lg }]}>
            On board
          </Text>
          {!vehicleId ? (
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Choose a vehicle to see what it is carrying.
            </Text>
          ) : manifestQuery.isLoading ? (
            <LoadingState label="Loading the manifest…" testID="manifest-onboard-loading" />
          ) : manifestQuery.isError ? (
            <ErrorState
              message="Could not load the vehicle manifest."
              onRetry={() => void manifestQuery.refetch()}
              testID="manifest-onboard-error"
            />
          ) : (
            <View testID="manifest-onboard-list" style={styles.list}>
              {onBoard.length === 0 ? (
                <Text
                  testID="manifest-onboard-empty"
                  style={[type.bodySm, { color: colors.onSurfaceVariant }]}
                >
                  Nothing on this vehicle yet
                </Text>
              ) : (
                onBoard.map(renderOnBoardRow)
              )}
            </View>
          )}

          <Text style={[type.headlineSm, { color: colors.onSurface, marginTop: spacing.lg }]}>
            At the depot
          </Text>
          {depotParcelsQuery.isError ? (
            <ErrorState
              message="Could not load the depot queue."
              onRetry={() => void depotParcelsQuery.refetch()}
              testID="manifest-depot-error"
            />
          ) : (
            <View testID="manifest-list" style={styles.list}>
              {depotParcels.length === 0 ? (
                <Text
                  testID="manifest-depot-empty"
                  style={[type.bodySm, { color: colors.onSurfaceVariant }]}
                >
                  No parcels waiting at the depot
                </Text>
              ) : (
                depotParcels.map(renderDepotRow)
              )}
            </View>
          )}

          {error ? (
            <Text testID="manifest-error" style={[type.bodySm, { color: colors.error }]}>
              {error}
            </Text>
          ) : null}
          {saved ? (
            <Text
              testID="manifest-saved"
              style={[type.bodySm, { color: colors.onSurfaceVariant, marginTop: spacing.sm }]}
            >
              {saved}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <PrimaryButton
              title={`Dispatch ${picked.length} parcels`}
              onPress={() => void dispatch()}
              disabled={!canDispatch}
              loading={saving}
              fullWidth
              testID="manifest-dispatch"
            />
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.xs },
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
  pick: {
    borderWidth: 1,
    borderRadius: radius.base,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  actions: { marginTop: spacing.md },
});
