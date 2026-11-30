// Exemplar A test — read screen pattern (jest.mock endpoints + RNTL).
import React from 'react';
import { waitFor } from '@testing-library/react-native';
import ParcelDetailScreen from '../../../../app/(app)/parcels/[code]';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ code: 'TP-TEST01' }),
  useRouter: () => ({ back: jest.fn() }),
}));
jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: { getParcel: jest.fn(), getTracking: jest.fn() },
}));
jest.mock('../../../lib/custody/capture', () => ({ rememberParcel: jest.fn() }));

const mockedGetParcel = endpoints.getParcel as jest.Mock;
const mockedGetTracking = endpoints.getTracking as jest.Mock;

beforeEach(() => {
  mockedGetParcel.mockReset();
  mockedGetTracking.mockReset();
  mockedGetTracking.mockResolvedValue({
    code: 'TP-TEST01',
    tracking: {
      milestones: ['Nairobi'],
      index: 0,
      label: 'Nairobi',
      gps: { lat: -1.2833, lon: 36.8167, recorded_at: '2026-11-30T08:00:00Z' },
      gps_stale: false,
      location_source: 'milestone+gps',
    },
  });
});

it('renders parcel summary and custody timeline', async () => {
  mockedGetParcel.mockResolvedValue({
    id: 7,
    code: 'TP-TEST01',
    status: 'in_transit',
    last_event: 'in_transit',
    timeline: [
      { event_type: 'registered', actor_id: 1, at: '2026-11-17T08:00:00Z' },
      { event_type: 'in_transit', actor_id: 2, at: '2026-11-17T09:00:00Z' },
    ],
  });
  const view = await renderWithProviders(<ParcelDetailScreen />);
  await waitFor(() => expect(view.getByTestId('parcel-content')).toBeTruthy());
  expect(view.getByTestId('parcel-code')).toBeTruthy();
  expect(view.getAllByText('TP-TEST01').length).toBeGreaterThan(0);
  expect(view.getByTestId('parcel-timeline')).toBeTruthy();
  expect(view.getAllByText('In transit').length).toBeGreaterThan(0);
});

it('plots the parcel position when a GPS fix exists', async () => {
  mockedGetParcel.mockResolvedValue({
    id: 7,
    code: 'TP-TEST01',
    status: 'in_transit',
    last_event: 'in_transit',
    timeline: [{ event_type: 'in_transit', actor_id: 2, at: '2026-11-17T09:00:00Z' }],
  });
  const view = await renderWithProviders(<ParcelDetailScreen />);
  await waitFor(() => expect(view.getByTestId('parcel-map')).toBeTruthy());
  expect(view.getByTestId('parcel-map-marker')).toBeTruthy();
});

it('shows an error state with retry when the request fails', async () => {
  mockedGetParcel.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<ParcelDetailScreen />);
  await waitFor(() => expect(view.getByTestId('parcel-error')).toBeTruthy());
  expect(view.getByText('Could not load this parcel.')).toBeTruthy();
});
