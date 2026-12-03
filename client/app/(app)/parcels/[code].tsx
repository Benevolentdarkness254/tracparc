// Exemplar A — READ-HEAVY screen. Flash builder clones this pattern for every
// detail/tracking/inbox screen. contract: GET /v1/parcels/:code (api.md §4).
//
// The door depends on who is asking. Staff read the staff projection (it
// carries the actor ids of the custody log). A customer reads their OWN
// parcel through GET /v1/my/parcels/:code, which answers for a parcel they
// SENT as well as one sent TO them — a customer is often both sides of the
// courier — and 404s anything else, so a customer never receives the
// internal actor ids.
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { Screen, StatusChip, Timeline, ErrorState, LoadingState, Card, DataRow, ParcelMap } from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useParcel, useOwnedParcel } from '../../../src/features/parcels/useParcel';
import { useTracking } from '../../../src/features/track/useTracking';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import type { ParcelStatus } from '../../../src/theme/tokens';

export default function ParcelDetailScreen() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const isCustomer = role === 'customer' || role === 'sender' || role === 'recipient';
  const staff = useParcel(code, !isCustomer);
  const owned = useOwnedParcel(code, isCustomer);
  const { data, isLoading, isError, refetch } = isCustomer ? owned : staff;
  // Tracking is a second read: the parcel projection carries the custody
  // timeline, the tracking projection carries the derived position. A parcel
  // without a vehicle fix simply has no map.
  const tracking = useTracking(code);

  const timeline = (data?.timeline ?? []).map((entry, index) => ({
    id: `${entry.event_type}-${entry.at ?? index}`,
    event_type: entry.event_type,
    at: entry.at,
  }));

  return (
    <Screen title={data?.code ?? code} onBack={() => router.back()} testID="parcel-detail">
      {isLoading ? (
        <LoadingState label="Loading parcel…" testID="parcel-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load this parcel."
          onRetry={() => void refetch()}
          testID="parcel-error"
        />
      ) : (
        <View testID="parcel-content" style={{ gap: spacing.md }}>
          <Card testID="parcel-summary">
            <View style={styles.statusRow}>
              <StatusChip status={data.status as ParcelStatus} testID="parcel-status" />
              <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{data.last_event}</Text>
            </View>
            <DataRow label="Parcel code" value={data.code} testID="parcel-code" />
            <DataRow label="Events recorded" value={String(data.timeline.length)} testID="parcel-events" />
          </Card>
          {tracking.data ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={[type.headlineSm, { color: colors.onSurface }]}>Live location</Text>
              <ParcelMap tracking={tracking.data.tracking} testID="parcel-map" />
            </View>
          ) : null}
          <Text style={[type.headlineSm, { color: colors.onSurface }]}>Custody timeline</Text>
          <Timeline events={timeline} testID="parcel-timeline" />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
