// ParcelMap — where the parcel is, on a map.
//
// The server exposes only the vehicle's latest fix: the public position door
// is deliberately narrow ("a live location is sensitive, so it carries only
// what the map needs"), so the map shows ONE marker rather than a route.
// Milestones are depot names, not coordinates — drawing a route line would
// need depot coordinates the API does not carry yet.
//
// When there is no fix the component says so instead of rendering an empty
// map: a blank canvas reads as "broken", a labelled placeholder reads as
// "not tracked yet".
//
// The drawing itself is platform-split (ParcelCanvas.native / .web) because
// react-native-maps cannot be imported on the web.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';
import type { TrackingState } from '../lib/api/endpoints';
import { ParcelCanvas } from './ParcelCanvas';

const DEFAULT_HEIGHT = 220;

export interface ParcelMapProps {
  tracking: TrackingState;
  height?: number;
  testID?: string;
}

export function ParcelMap({ tracking, height = DEFAULT_HEIGHT, testID = 'parcel-map' }: ParcelMapProps) {
  const { colors } = useTheme();
  const fix = tracking.gps;

  if (!fix) {
    return (
      <Placeholder
        testID={`${testID}-placeholder`}
        icon="map-marker-off-outline"
        title={tracking.label ? `At ${tracking.label}` : 'No position yet'}
        detail={
          tracking.location_source === 'milestone'
            ? 'Position comes from the custody log — the vehicle has not reported a fix.'
            : 'The vehicle has not reported a position for this parcel.'
        }
      />
    );
  }

  return (
    <View
      testID={testID}
      style={[styles.frame, { height, borderColor: colors.outlineVariant, backgroundColor: colors.card }]}
    >
      <ParcelCanvas
        latitude={fix.lat}
        longitude={fix.lon}
        label={tracking.label || 'Parcel location'}
        stale={tracking.gps_stale}
        pinColor={tracking.gps_stale ? colors.onSurfaceVariant : colors.primary}
        testID={`${testID}-view`}
        markerTestID={`${testID}-marker`}
      />
      <View pointerEvents="none" style={[styles.banner, { backgroundColor: colors.scrim }]}>
        <Text style={[type.labelSm, { color: colors.inverseOnSurface }]}>
          {tracking.gps_stale ? 'Last known position — may be out of date' : 'Live position'}
        </Text>
      </View>
    </View>
  );
}

function Placeholder({
  icon,
  title,
  detail,
  testID,
}: {
  icon: string;
  title: string;
  detail: string;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.placeholder, { backgroundColor: colors.card, borderColor: colors.outlineVariant }]}
    >
      <MaterialCommunityIcons name={icon as never} size={22} color={colors.onSurfaceVariant} />
      <View style={styles.placeholderText}>
        <Text style={[type.labelMd, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1, borderRadius: radius.base, overflow: 'hidden' },
  banner: {
    position: 'absolute',
    left: spacing.sm,
    bottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  placeholder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.base,
    padding: spacing.lg,
  },
  placeholderText: { flexShrink: 1, gap: spacing.xs },
});
