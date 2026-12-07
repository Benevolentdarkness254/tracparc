// One Mapbox canvas for every build: @rnmapbox/maps resolves to the native SDK
// on Android/iOS and to mapbox-gl on web, so no platform split is needed.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, MapView, MarkerView } from '@rnmapbox/maps';
import { useTheme } from '../theme/ThemeProvider';
import { MAPBOX_STYLE_URL } from '../lib/config/mapbox';

export interface ParcelCanvasProps {
  latitude: number;
  longitude: number;
  label: string;
  stale: boolean;
  pinColor: string;
  testID: string;
  markerTestID: string;
}

// Roughly the 2–3 km the previous region delta framed.
const ZOOM = 13;

export function ParcelCanvas({
  latitude,
  longitude,
  label,
  stale,
  pinColor,
  testID,
  markerTestID,
}: ParcelCanvasProps) {
  const { colors } = useTheme();

  return (
    <MapView style={StyleSheet.absoluteFill} styleURL={MAPBOX_STYLE_URL} testID={testID}>
      <Camera
        defaultSettings={{ centerCoordinate: [longitude, latitude], zoomLevel: ZOOM }}
        centerCoordinate={[longitude, latitude]}
        zoomLevel={ZOOM}
        animationDuration={400}
      />
      <MarkerView coordinate={[longitude, latitude]} anchor={{ x: 0.5, y: 0.5 }}>
        {/* A stale fix is drawn hollow, so colour alone distinguishes it. */}
        <View
          testID={markerTestID}
          accessibilityLabel={label}
          style={[
            styles.marker,
            {
              borderColor: stale ? pinColor : colors.surface,
              backgroundColor: stale ? colors.surface : pinColor,
            },
          ]}
        />
      </MarkerView>
    </MapView>
  );
}

const styles = StyleSheet.create({
  marker: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
  },
});
