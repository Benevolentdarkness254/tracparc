// Manual jest mock for @rnmapbox/maps: the real module has no JS fallback
// under jest, so the map renders a plain View while keeping its testIDs.
import React from 'react';
import { View } from 'react-native';

export function MapView({ children, testID }: { children?: React.ReactNode; testID?: string }) {
  return <View testID={testID ?? 'map-view'}>{children}</View>;
}

export function Camera() {
  return null;
}

export function MarkerView({ children }: { children?: React.ReactNode }) {
  return <View>{children}</View>;
}

const Mapbox = { setAccessToken: jest.fn() };

export default Mapbox;
