// Native map canvas — the ONLY file that imports react-native-maps.
//
// Metro picks ParcelCanvas.web.tsx for the web platform. That is not a
// nicety: react-native-maps' native specs call codegenNativeComponent, which
// react-native-web does not provide, so importing the package on the web
// crashes the app at load with
// "_reactNativeWebDistIndex.codegenNativeComponent is not a function".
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

// Zoom window around the fix: tight enough to read a neighbourhood, wide
// enough that a coarse phone fix still lands inside the viewport.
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

  // The marker moves as new fixes arrive, so the viewport must follow it.
  // initialRegion alone only frames the FIRST fix: after a few polls the
  // vehicle can drive out of the visible map while the marker is still there.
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
