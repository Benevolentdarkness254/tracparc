// Manual jest mock for react-native-maps: the native MapView has no JS fallback, so under jest
// it renders a plain View with the same testIDs, in one place for every screen that draws a map.
import React from 'react';
import { View } from 'react-native';

export function MapView({ children, testID }: { children?: React.ReactNode; testID?: string }) {
  return <View testID={testID ?? 'map-view'}>{children}</View>;
}

export function Marker({ testID }: { testID?: string }) {
  return <View testID={testID ?? 'map-marker'} />;
}

export default MapView;
