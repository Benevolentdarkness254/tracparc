// Depot map: one pin per depot, coloured from SACCO branding (D9).
// A depot without lat/lon shows as a list row without a pin; the map
// centres on the depots that have coordinates. Missing Mapbox token
// falls back to a labelled placeholder (never a blank screen).
import React, { useCallback } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Camera, MapView, MarkerView } from '@rnmapbox/maps';
import { useTheme } from '../theme/ThemeProvider';
import { MAPBOX_STYLE_URL, hasMapbox } from '../lib/config/mapbox';
import { radius, spacing, type } from '../theme/tokens';
import { useResolvedBranding } from '../theme/BrandProvider';

export interface DepotMapPin {
  depot_id: number;
  name: string;
  latitude: number;
  longitude: number;
}

export interface DepotMapProps {
  pins: DepotMapPin[];
  height?: number;
  testID?: string;
  onPressPin?: (depotId: number) => void;
}

const DEFAULT_HEIGHT = 300;

export function DepotMap({
  pins,
  height = DEFAULT_HEIGHT,
  testID = 'depot-map',
  onPressPin,
}: DepotMapProps) {
  const { colors } = useTheme();
  const branding = useResolvedBranding();
  const located = pins.filter((p) => p.latitude != null && p.longitude != null);
  const pinColor = branding.primary_color || colors.primary;

  if (!hasMapbox) {
    return (
      <Placeholder
        testID={`${testID}-placeholder`}
        icon="map-marker-question-outline"
        title="Map unavailable"
        detail="The depot map is not configured on this build."
      />
    );
  }

  if (located.length === 0) {
    return (
      <Placeholder
        testID={`${testID}-placeholder`}
        icon="map-marker-off-outline"
        title="No depot positions"
        detail="Depots have no latitude/longitude yet — set them in the depot list."
      />
    );
  }

  // Centre on the average of located depots.
  const centerLat =
    located.reduce((sum, p) => sum + p.latitude, 0) / located.length;
  const centerLon =
    located.reduce((sum, p) => sum + p.longitude, 0) / located.length;

  return (
    <View
      testID={testID}
      style={[styles.frame, { height, borderColor: colors.outlineVariant, backgroundColor: colors.card }]}
    >
      <MapView style={StyleSheet.absoluteFill} styleURL={MAPBOX_STYLE_URL} testID={`${testID}-view`}>
        <Camera
          defaultSettings={{ centerCoordinate: [centerLon, centerLat], zoomLevel: 12 }}
          centerCoordinate={[centerLon, centerLat]}
          zoomLevel={12}
          animationDuration={400}
        />
        {located.map((pin) => (
          <MarkerView
            key={pin.depot_id}
            coordinate={[pin.longitude, pin.latitude]}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <TouchableOpacity
              testID={`${testID}-marker-${pin.depot_id}`}
              accessibilityLabel={pin.name}
              onPress={onPressPin ? () => onPressPin(pin.depot_id) : undefined}
              style={[
                styles.marker,
                { borderColor: pinColor, backgroundColor: pinColor },
              ]}
            />
          </MarkerView>
        ))}
      </MapView>
      <View pointerEvents="none" style={[styles.banner, { backgroundColor: colors.scrim }]}>
        <Text style={[type.labelSm, { color: colors.inverseOnSurface }]}>
          {located.length} depot{located.length === 1 ? '' : 's'}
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
  marker: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
  },
});
