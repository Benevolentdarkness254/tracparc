// Manual jest mock for react-native-maps.
//
// The real MapView is a native view with no JS fallback, so under jest it
// renders a plain View that keeps the same testIDs the map component sets.
// Keeping the mock in one place means every screen that draws a map asserts
// on the same markers.
import React from 'react';
import { View } from 'react-native';

export function MapView({ children, testID }: { children?: React.ReactNode; testID?: string }) {
  return <View testID={testID ?? 'map-view'}>{children}</View>;
}

export function Marker({ testID }: { testID?: string }) {
  return <View testID={testID ?? 'map-marker'} />;
}

export default MapView;
