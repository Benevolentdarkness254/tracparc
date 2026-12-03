// Native map canvas — the only file importing react-native-maps; Metro serves
// ParcelCanvas.web.tsx on web, where its native specs crash the bundle.
import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

export interface ParcelCanvasProps {
  latitude: number;
  longitude: number;
  label: string;
  stale: boolean;
  pinColor: string;
  testID: string;
  markerTestID: string;
}

// Tight enough to read a neighbourhood, wide enough for a coarse fix.
const REGION_DELTA = 0.02;

export function ParcelCanvas({
  latitude,
  longitude,
  label,
  stale,
  pinColor,
  testID,
  markerTestID,
}: ParcelCanvasProps) {
  const mapRef = useRef<MapView>(null);

  // initialRegion only frames the first fix, so follow later polls or the
  // vehicle drives out of the viewport.
  useEffect(() => {
    mapRef.current?.animateToRegion(
      {
        latitude,
        longitude,
        latitudeDelta: REGION_DELTA,
        longitudeDelta: REGION_DELTA,
      },
      400,
    );
  }, [latitude, longitude]);

  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={{
        latitude,
        longitude,
        latitudeDelta: REGION_DELTA,
        longitudeDelta: REGION_DELTA,
      }}
      toolbarEnabled={false}
      testID={testID}
    >
      <Marker
        coordinate={{ latitude, longitude }}
        title={label}
        description={stale ? 'Last known position' : 'Current position'}
        pinColor={pinColor}
        tracksViewChanges={false}
        testID={markerTestID}
      />
    </MapView>
  );
}
