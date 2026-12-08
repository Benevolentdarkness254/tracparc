// Crew ↔ vehicle assignments: the roster comes from the server, and writes are
// direct — the old assignment is retired, never deleted, because the custody
// trail may reference the vehicle.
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

  const [picked, setPicked] = useState<Map<number, string>>(() => new Map());
  const [busyUser, setBusyUser] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Assigned rows stay compact: the vehicle and the two actions are enough.
  // The picker only appears once the user asks to change the assignment.
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());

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
      await queryClient.invalidateQueries({ queryKey: ['crew-assignments'] });
      setExpanded((current) => {
        const next = new Set(current);
        next.delete(userId);
        return next;
      });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusyUser(null);
    }
  }

  function toggleExpanded(userId: number, open: boolean) {
    setExpanded((current) => {
      const next = new Set(current);
      if (open) next.add(userId);
      else next.delete(userId);
      return next;
    });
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
        {assignment.vehicle_id != null && !expanded.has(assignment.user_id) ? (
          <View style={styles.actions}>
            <SecondaryButton
              title="Change vehicle"
              onPress={() => toggleExpanded(assignment.user_id, true)}
              disabled={busy}
              testID={`crew-change-${assignment.user_id}`}
            />
            <SecondaryButton
              title="Unassign"
              onPress={() => void assign(assignment.user_id, null)}
              disabled={busy}
              testID={`crew-unassign-${assignment.user_id}`}
            />
          </View>
        ) : (
          <>
            <View style={styles.assignRow}>
              <View style={styles.picker}>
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
              </View>
              {/* The picker carries its own bottom margin; match it so the
                  button lines up with the trigger, not the margin box. */}
              <View style={styles.assignAction}>
                <PrimaryButton
                  title="Assign"
                  onPress={() => {
                    if (chosen !== null) void assign(assignment.user_id, Number(chosen));
                  }}
                  disabled={chosen === null || busy}
                  loading={busy}
                  testID={`crew-assign-${assignment.user_id}`}
                />
              </View>
            </View>
            {assignment.vehicle_id != null ? (
              <SecondaryButton
                title="Cancel"
                onPress={() => toggleExpanded(assignment.user_id, false)}
                disabled={busy}
                testID={`crew-cancel-${assignment.user_id}`}
              />
            ) : null}
          </>
        )}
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
  assignRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  assignAction: { marginBottom: spacing.md },
  picker: { flex: 1, minWidth: 0 },
});
