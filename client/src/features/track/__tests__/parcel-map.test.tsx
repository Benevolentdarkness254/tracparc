// ParcelMap — a map view must never be a blank canvas: with a fix it plots
// the marker, without one it says why there is no marker. The web build
// cannot import react-native-maps at all, so the web canvas states the
// coordinates instead of drawing a map.
import React from 'react';
import { renderWithProviders } from '../../../test/render';
import { ParcelMap } from '../../../components';
import { ParcelCanvas as WebParcelCanvas } from '../../../components/ParcelCanvas.web';
import type { TrackingState } from '../../../lib/api/endpoints';

const withFix: TrackingState = {
  milestones: ['Nairobi', 'Nakuru'],
  index: 1,
  label: 'Nakuru',
  vehicle_id: 1,
  gps: { lat: -0.303099, lon: 36.080025, recorded_at: '2026-11-30T08:00:00Z' },
  gps_stale: false,
  location_source: 'milestone+gps',
};

it('plots the latest GPS fix', async () => {
  const view = await renderWithProviders(<ParcelMap tracking={withFix} testID="map" />);
  expect(view.getByTestId('map-view')).toBeTruthy();
  expect(view.getByTestId('map-marker')).toBeTruthy();
  expect(view.getByText('Live position')).toBeTruthy();
});

it('flags a stale fix as the last known position', async () => {
  const view = await renderWithProviders(
    <ParcelMap tracking={{ ...withFix, gps_stale: true }} testID="map" />
  );
  expect(view.getByTestId('map-marker')).toBeTruthy();
  expect(view.getByText('Last known position — may be out of date')).toBeTruthy();
});

it('explains itself instead of drawing an empty map when there is no fix', async () => {
  const view = await renderWithProviders(
    <ParcelMap
      tracking={{
        milestones: ['Nairobi'],
        index: 0,
        label: 'Nairobi',
        gps_stale: false,
        location_source: 'milestone',
      }}
      testID="map"
    />
  );
  expect(view.getByTestId('map-placeholder')).toBeTruthy();
  expect(view.queryByTestId('map-view')).toBeNull();
  expect(view.getByText('At Nairobi')).toBeTruthy();
});

it('draws the map itself on the web canvas', async () => {
  const view = await renderWithProviders(
    <WebParcelCanvas
      latitude={-0.303099}
      longitude={36.080025}
      label="Nakuru"
      stale={false}
      pinColor="#0B60FE"
      testID="map-view"
      markerTestID="map-marker"
    />
  );
  expect(view.getByTestId('map-view')).toBeTruthy();
  // The web build cannot use react-native-maps, so it draws the tile grid
  // itself and puts the marker on the fix.
  expect(view.getAllByTestId('map-tile').length).toBeGreaterThan(0);
  expect(view.getByTestId('map-marker')).toBeTruthy();
  expect(view.getByText(/-0\.3031, 36\.0800/)).toBeTruthy();
  expect(view.getByText('Nakuru')).toBeTruthy();
  // OSM tiles require attribution.
  expect(view.getByText(/OpenStreetMap contributors/)).toBeTruthy();
});
