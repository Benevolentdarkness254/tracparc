// Depot registry: depot list with map pins, location setting, and depot→
// handler assignments. Ops manager / tech_admin controlled (server 403s).
// Depot lat/lon + assignments are reference data — retired, never deleted (D2).
import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, StyleSheet, Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  Screen,
  Card,
  DataRow,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
  Snackbar,
  DepotMap,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints, depotEndpoints, type DepotLocation } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];

interface DepotRow {
  id: string;
  name: string;
  source: string;
  latitude?: string;
  longitude?: string;
  depot_id?: number;
}

interface AssignmentRow {
  assignment_id: number;
  handler_name: string;
  handler_phone: string;
  depot_name: string;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
}

export default function DepotsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const scope = useAuthStore((s) => s.identity?.scope);
  const allowed = !!role && ADMIN_ROLES.includes(role);
  const isPlatform = scope === 'platform';

  const { data: depotsData, isLoading: depotsLoading, refetch: refetchDepots } = useQuery({
    queryKey: ['depots'],
    queryFn: () => endpoints.getDepots(),
    enabled: allowed,
  });

  const { data: assignmentsData, isLoading: assignmentsLoading, refetch: refetchAssignments } =
    useQuery({
      queryKey: ['depot-handler-assignments'],
      queryFn: () => depotEndpoints.getDepotHandlerAssignments(),
      enabled: allowed,
    });

  const [locationModal, setLocationModal] = useState<{ depotId: number; name: string } | null>(null);
  const [latInput, setLatInput] = useState('');
  const [lonInput, setLonInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Merge depot rows with their locations and assignments.
  const depots: DepotRow[] = (depotsData ?? []).map((row) => ({
    id: row.id ?? '',
    name: row.name ?? '',
    source: row.source ?? '',
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
    depot_id: row.id ? Number(row.id) : undefined,
  }));

  const assignmentsByDepot = new Map<number, AssignmentRow[]>();
  (assignmentsData?.assignments ?? []).forEach((a) => {
    const list = assignmentsByDepot.get(a.depot_id) ?? [];
    list.push({
      assignment_id: a.assignment_id,
      handler_name: a.handler_name,
      handler_phone: a.handler_phone,
      depot_name: a.depot_name,
      status: a.status,
      latitude: a.latitude,
      longitude: a.longitude,
    });
    assignmentsByDepot.set(a.depot_id, list);
  });

  const pins = depots
    .filter((d) => d.latitude && d.longitude)
    .map((d) => ({
      depot_id: Number(d.id),
      name: d.name,
      latitude: Number(d.latitude),
      longitude: Number(d.longitude),
    }));

  async function setLocation(depotId: number, name: string) {
    setLocationModal({ depotId, name });
    // Pre-fill if we already have a location.
    const d = depots.find((x) => Number(x.id) === depotId);
    setLatInput(d?.latitude ?? '');
    setLonInput(d?.longitude ?? '');
  }

  async function onSaveLocation() {
    if (!locationModal) return;
    const lat = parseFloat(latInput);
    const lon = parseFloat(lonInput);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setNotice('Enter valid latitude and longitude.');
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await depotEndpoints.setDepotLocation(locationModal.depotId, lat, lon, 'Set from client');
      await refetchDepots();
      await refetchAssignments();
      setLocationModal(null);
      setNotice('Depot location saved.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onAssignHandler(handlerUserId: number, depotId: number) {
    setSaving(true);
    setNotice(null);
    try {
      await depotEndpoints.assignDepotHandler(handlerUserId, depotId, 'Assigned from client');
      await refetchAssignments();
      setNotice('Handler assigned to depot.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onRetireAssignment(assignmentId: number) {
    setSaving(true);
    setNotice(null);
    try {
      await depotEndpoints.retireDepotHandlerAssignment(assignmentId);
      await refetchAssignments();
      setNotice('Assignment retired.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onReinstateAssignment(assignmentId: number) {
    setSaving(true);
    setNotice(null);
    try {
      await depotEndpoints.reinstateDepotHandlerAssignment(assignmentId);
      await refetchAssignments();
      setNotice('Assignment reinstated.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const depotPins = useCallback(() => pins, [pins]);

  if (!allowed) {
    return (
      <Screen title="Depots" testID="depots-screen">
        <EmptyState
          icon="lock-outline"
          title="Depot registry"
          message="Depot administration is available to ops managers and tech admins"
          testID="depots-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen
      title="Depots"
      testID="depots-screen"
      footer={
        <View style={styles.footer}>
          <SecondaryButton
            title={isPlatform ? 'Switch SACCO' : 'Refresh'}
            onPress={isPlatform ? () => router.push('/registry') : () => void refetchDepots()}
            testID="depots-switch"
          />
          <PrimaryButton
            title={saving ? 'Saving…' : 'Refresh'}
            onPress={() => void refetchDepots()}
            disabled={saving}
            testID="depots-refresh"
          />
        </View>
      }
    >
      {depotsLoading || assignmentsLoading ? (
        <LoadingState label="Loading depots…" testID="depots-loading" />
      ) : depotsData === undefined || assignmentsData === undefined ? (
        <ErrorState message="Could not load depots." onRetry={() => void refetchDepots()} testID="depots-error" />
      ) : depots.length === 0 ? (
        <EmptyState
          icon="warehouse"
          title="No depots"
          message="Depots appear here once reference data is imported or entered."
          testID="depots-empty"
        />
      ) : (
        <View style={styles.list}>
          <Card testID="depots-map-card" style={styles.mapCard}>
            <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
              Depot map — pins coloured from SACCO branding
            </Text>
            <DepotMap pins={pins} testID="depots-map-view" />
          </Card>

          <View style={styles.sectionTitle}>
            <Text style={[type.headlineSm, { color: colors.onSurface }]}>Depot list</Text>
          </View>
          {depots.map((depot) => {
            const assignees = assignmentsByDepot.get(Number(depot.id)) ?? [];
            const hasLocation = Boolean(depot.latitude && depot.longitude);
            const locationText = hasLocation
              ? `${depot.latitude}, ${depot.longitude}`
              : 'Not set';
            return (
              <Card
                key={depot.id}
                testID={`depot-row-${depot.id}`}
                style={styles.row}
                onPress={() => {
                  if (allowed) setLocation(Number(depot.id), depot.name);
                }}
              >
                <DataRow
                  label="Depot"
                  value={depot.name}
                  icon="warehouse"
                  testID={`depot-name-${depot.id}`}
                />
                <DataRow
                  label="Location"
                  value={locationText}
                  icon={hasLocation ? 'map-marker' : 'map-marker-off-outline'}
                  testID={`depot-location-${depot.id}`}
                />
                <DataRow
                  label="Source"
                  value={depot.source}
                  testID={`depot-source-${depot.id}`}
                />
                {assignees.length > 0 ? (
                  <View style={styles.assigneeList}>
                    {assignees.map((a) => (
                      <View
                        key={a.assignment_id}
                        style={styles.assigneeRow}
                      >
                        <Text style={[type.bodySm, { color: colors.onSurface }]}>
                          {a.handler_name} ({a.handler_phone})
                        </Text>
                        <Text style={[type.labelSm, { color: a.status === 'active' ? colors.onPrimaryContainer : colors.onSurfaceVariant }]}>
                          {a.status === 'active' ? 'Active' : 'Retired'}
                        </Text>
                        <SecondaryButton
                          title={a.status === 'active' ? 'Retire' : 'Reinstate'}
                          onPress={() =>
                            a.status === 'active'
                              ? onRetireAssignment(a.assignment_id)
                              : onReinstateAssignment(a.assignment_id)
                          }
                          testID={`depot-assign-${a.assignment_id}`}
                        />
                      </View>
                    ))}
                  </View>
                ) : null}
                {allowed && (
                  <SecondaryButton
                    title="Set location"
                    onPress={() => setLocation(Number(depot.id), depot.name)}
                    testID={`depot-set-location-${depot.id}`}
                  />
                )}
              </Card>
            );
          })}
        </View>
      )}
      <Snackbar message={notice ?? ''} visible={!!notice} onDismiss={() => setNotice(null)} testID="depots-snackbar" />

      {locationModal ? (
        <View style={styles.modalOverlay}>
          <Card style={styles.modal} testID="depot-location-modal">
            <Text style={[type.headlineSm, { color: colors.onSurface }]}>
              Set location for {locationModal.name}
            </Text>
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Latitude / longitude in decimal degrees (Kenya: approx. -4 to 5 lat, 34 to 42 lon)
            </Text>
            <TextInput
              testID="depot-lat-input"
              placeholder="Latitude"
              value={latInput}
              onChangeText={setLatInput}
              keyboardType="numeric"
              style={[
                styles.input,
                { color: colors.onSurface, borderColor: colors.outlineVariant },
              ]}
            />
            <TextInput
              testID="depot-lon-input"
              placeholder="Longitude"
              value={lonInput}
              onChangeText={setLonInput}
              keyboardType="numeric"
              style={[
                styles.input,
                { color: colors.onSurface, borderColor: colors.outlineVariant },
              ]}
            />
            <View style={styles.modalActions}>
              <SecondaryButton
                title="Cancel"
                onPress={() => setLocationModal(null)}
                testID="depot-location-cancel"
              />
              <PrimaryButton
                title={saving ? 'Saving…' : 'Save'}
                onPress={() => void onSaveLocation()}
                disabled={saving}
                testID="depot-location-save"
              />
            </View>
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  mapCard: { marginBottom: spacing.md },
  sectionTitle: { marginBottom: spacing.sm },
  row: { gap: spacing.xs },
  assigneeList: { gap: spacing.xs, marginTop: spacing.xs },
  assigneeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  input: {
    minHeight: 44,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.base,
    marginBottom: spacing.sm,
  },
  modalOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  modal: {
    width: '88%',
    maxWidth: 420,
    padding: spacing.lg,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  footer: { flexDirection: 'row', gap: spacing.sm },
});
