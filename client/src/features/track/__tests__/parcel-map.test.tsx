// ParcelMap test: a map is never a blank canvas — a fix plots the marker, no
// fix (or no Mapbox token) says why.
import React from 'react';
import { renderWithProviders } from '../../../test/render';
import { ParcelMap } from '../../../components';
import type { TrackingState } from '../../../lib/api/endpoints';

// Mutable so one test can exercise the tokenless build.
jest.mock('../../../lib/config/mapbox', () => {
  const state = { hasMapbox: true };
  return {
    get hasMapbox() {
      return state.hasMapbox;
    },
    MAPBOX_STYLE_URL: 'mapbox://styles/mapbox/light-v11',
    __state: state,
  };
});

const mapboxMock = jest.requireMock('../../../lib/config/mapbox') as unknown as {
  __state: { hasMapbox: boolean };
};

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

it('says the map is unavailable when the build has no Mapbox token', async () => {
  mapboxMock.__state.hasMapbox = false;
  try {
    const view = await renderWithProviders(<ParcelMap tracking={withFix} testID="map" />);
    expect(view.getByTestId('map-placeholder')).toBeTruthy();
    expect(view.queryByTestId('map-view')).toBeNull();
    expect(view.getByText('Map unavailable')).toBeTruthy();
  } finally {
    mapboxMock.__state.hasMapbox = true;
  }
});
