// Crew ↔ vehicle assignments — the depot decides who drives which vehicle.
//
// The roster comes from the server (every vehicle_crew member of the tenant),
// so this screen never invents a crew list and never hides an unassigned
// member. Assigning and unassigning are direct API writes: the server owns
// the assignment table and retires the old assignment instead of deleting it
// (the custody trail may already reference the vehicle).
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Screen,
  SelectField,
  PrimaryButton,
  SecondaryButton,
  EmptyState,
  ErrorState,
  LoadingState,
  type SelectOption,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import type { CrewAssignment } from '../../../src/lib/api/endpoints';

export default function CrewScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.identity?.role);
  const isStaff = role === 'depot_handler' || role === 'parcel_ops_manager';

  // The vehicle the handler picked for a row, until the assignment is saved.
  const [picked, setPicked] = useState<Map<number, string>>(() => new Map());
  const [busyUser, setBusyUser] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['crew-assignments'],
    queryFn: endpoints.getCrewAssignments,
    enabled: isStaff,
  });
  const vehiclesQuery = useQuery({
    queryKey: ['registry-vehicles-dispatch'],
    queryFn: endpoints.getVehicles,
    enabled: isStaff,
  });

  const vehicleOptions: SelectOption[] = (vehiclesQuery.data ?? []).map((v) => ({
    value: String(v.id ?? ''),
    label:
      [v.plate, v.capacity_kg ? `${v.capacity_kg} kg` : ''].filter(Boolean).join(' · ') ||
      `Vehicle ${v.id}`,
  }));

  async function assign(userId: number, vehicleId: number | null) {
    setBusyUser(userId);
    setError(null);
    try {
      await endpoints.assignCrewToVehicle(userId, vehicleId);
      setPicked((current) => {
        const next = new Map(current);
        next.delete(userId);
        return next;
      });
      // The roster now shows the new vehicle (or no vehicle): refresh it.
      await queryClient.invalidateQueries({ queryKey: ['crew-assignments'] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusyUser(null);
    }
  }

  if (!isStaff) {
    return (
      <Screen title="Crew" testID="crew">
        <EmptyState
          title="Depot staff only"
          message="Crew assignments are managed by the depot."
          testID="crew-forbidden"
        />
      </Screen>
    );
  }

  const assignments: CrewAssignment[] = query.data ?? [];

  const renderRow = (assignment: CrewAssignment) => {
    const chosen =
      picked.get(assignment.user_id) ??
      (assignment.vehicle_id != null ? String(assignment.vehicle_id) : null);
    const busy = busyUser === assignment.user_id;
    return (
      <View key={assignment.user_id} testID={`crew-row-${assignment.user_id}`} style={styles.row}>
        <View style={styles.rowMain}>
          <Text
            testID={`crew-name-${assignment.user_id}`}
            style={[type.labelMd, { color: colors.onSurface }]}
          >
            {assignment.name}
          </Text>
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{assignment.phone}</Text>
          <Text
            testID={`crew-vehicle-${assignment.user_id}`}
            style={[type.bodySm, { color: colors.onSurfaceVariant }]}
          >
            {assignment.vehicle_id != null
              ? `${assignment.plate ?? 'Vehicle'} · #${assignment.vehicle_id}`
              : 'Unassigned'}
          </Text>
        </View>
        <SelectField
          label="Vehicle"
          value={chosen}
          options={vehicleOptions}
          onSelect={(v) =>
            setPicked((current) => {
              const next = new Map(current);
              next.set(assignment.user_id, v);
              return next;
            })
          }
          placeholder="Select a vehicle…"
          disabled={busy}
          testID={`crew-vehicle-select-${assignment.user_id}`}
        />
        <View style={styles.actions}>
          <PrimaryButton
            title="Assign"
            onPress={() => {
              if (chosen !== null) void assign(assignment.user_id, Number(chosen));
            }}
            disabled={chosen === null || busy}
            loading={busy}
            testID={`crew-assign-${assignment.user_id}`}
          />
          {assignment.vehicle_id != null ? (
            <SecondaryButton
              title="Unassign"
              onPress={() => void assign(assignment.user_id, null)}
              disabled={busy}
              testID={`crew-unassign-${assignment.user_id}`}
            />
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <Screen title="Crew" onBack={() => router.back()} testID="crew">
      {query.isLoading ? (
        <LoadingState label="Loading the crew…" testID="crew-loading" />
      ) : query.isError ? (
        <ErrorState
          message="Could not load the crew roster."
          onRetry={() => void query.refetch()}
          testID="crew-error-state"
        />
      ) : assignments.length === 0 ? (
        <EmptyState
          title="No crew members"
          message="Vehicle crew members of this SACCO appear here."
          testID="crew-empty"
        />
      ) : (
        <View testID="crew-list" style={styles.list}>
          {assignments.map(renderRow)}
        </View>
      )}
      {error ? (
        <Text testID="crew-error" style={[type.bodySm, { color: colors.error }]}>
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.base,
  },
  rowMain: { gap: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
