// Where the parcel is: one marker, not a route — milestones are names, not
// coordinates. A missing fix or a build without a Mapbox token shows a labelled
// placeholder rather than a blank canvas.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';
import type { TrackingState } from '../lib/api/endpoints';
import { hasMapbox } from '../lib/config/mapbox';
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

  if (!hasMapbox) {
    return (
      <Placeholder
        testID={`${testID}-placeholder`}
        icon="map-marker-question-outline"
        title="Map unavailable"
        detail="The live map is not configured on this build."
      />
    );
  }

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
