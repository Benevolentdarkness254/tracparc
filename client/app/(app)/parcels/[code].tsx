// Exemplar A — READ-HEAVY screen. Flash builder clones this pattern for every
// detail/tracking/inbox screen. contract: GET /v1/parcels/:code (api.md §4).
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { Screen, StatusChip, Timeline, ErrorState, LoadingState, Card, DataRow } from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useParcel } from '../../../src/features/parcels/useParcel';
import type { ParcelStatus } from '../../../src/theme/tokens';

export default function ParcelDetailScreen() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useParcel(code);

  const timeline = (data?.timeline ?? []).map((entry) => ({
    id: `${entry.event_type}-${entry.at ?? ''}`,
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
