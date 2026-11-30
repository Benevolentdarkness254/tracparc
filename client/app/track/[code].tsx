// PUBLIC tracking page — reachable without a session (SMS deep-link target).
// Deliberately shows only the server's stripped projection: no actor, phone or
// name. The location panel uses the derived manifest/GPS state.
import React from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import {
  Screen,
  Card,
  DataRow,
  StatusChip,
  Timeline,
  type TimelineEvent,
  LoadingState,
  ErrorState,
  ProgressBar,
  ParcelMap,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import type { ParcelStatus } from '../../src/theme/tokens';
import { usePublicTrack, usePublicTracking } from '../../src/features/track/usePublicTrack';

export default function PublicTrack() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = (params.code ?? '').toUpperCase();
  const { colors } = useTheme();
  const track = usePublicTrack(code);
  const tracking = usePublicTracking(code);

  if (track.isLoading) {
    return (
      <Screen title="Track parcel" testID="public-track-screen">
        <LoadingState label="Looking up parcel…" testID="public-loading" />
      </Screen>
    );
  }
  if (track.isError || !track.data) {
    return (
      <Screen title="Track parcel" testID="public-track-screen">
        <ErrorState
          title="Parcel not found"
          message="Check the code from your SMS and try again."
          onRetry={() => void track.refetch()}
          testID="public-error"
        />
      </Screen>
    );
  }

  const timeline: TimelineEvent[] = track.data.timeline.map((e, i) => ({
    id: String(i),
    event_type: e.event_type,
    at: e.at,
  }));

  return (
    <Screen title="Track parcel" testID="public-track-screen">
      <Text testID="public-code" style={[type.headlineLg, { color: colors.onSurface }]}>
        {track.data.code}
      </Text>
      <View style={{ marginTop: spacing.sm, marginBottom: spacing.md }}>
        <StatusChip status={track.data.status as ParcelStatus} testID="public-status" />
      </View>

      {tracking.data ? (
        <View style={{ marginBottom: spacing.md }}>
          <ParcelMap tracking={tracking.data.tracking} testID="public-map" />
        </View>
      ) : null}

      {tracking.data ? <LocationPanel state={tracking.data.tracking} /> : null}

      <Text style={[type.headlineSm, { color: colors.onSurface, marginBottom: spacing.sm }]}>
        Custody history
      </Text>
      <Card testID="public-history">
        <Timeline events={timeline} testID="public-timeline" />
      </Card>
    </Screen>
  );
}

function LocationPanel({ state }: { state: import('../../src/lib/api/endpoints').TrackingState }) {
  const { colors } = useTheme();
  const progress = state.index >= 0 && state.milestones.length > 0
    ? (state.index + 1) / state.milestones.length
    : 0;
  return (
    <Card testID="public-tracking">
      <DataRow label="Location" value={state.label || 'Not yet handed over'} testID="public-location" />
      <DataRow label="Source" value={state.location_source} testID="public-source" />
      {state.vehicle_id ? <DataRow label="Vehicle" value={`#${state.vehicle_id}`} testID="public-vehicle" /> : null}
      {state.gps ? (
        <DataRow
          label="GPS"
          value={`${state.gps.lat.toFixed(4)}, ${state.gps.lon.toFixed(4)}${state.gps_stale ? ' (stale)' : ''}`}
          testID="public-gps"
        />
      ) : null}
      <View style={{ marginTop: spacing.sm }}>
        <ProgressBar progress={progress} label="Journey progress" testID="public-progress" />
      </View>
      <Text style={[type.bodySm, { color: colors.onSurfaceVariant, marginTop: spacing.sm }]}>
        Location is derived from the immutable custody log and vehicle checkpoints.
      </Text>
    </Card>
  );
}
