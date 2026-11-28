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
  endpoints: { getParcel: jest.fn() },
}));
jest.mock('../../../lib/custody/capture', () => ({ rememberParcel: jest.fn() }));

const mockedGetParcel = endpoints.getParcel as jest.Mock;

beforeEach(() => mockedGetParcel.mockReset());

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

it('shows an error state with retry when the request fails', async () => {
  mockedGetParcel.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<ParcelDetailScreen />);
  await waitFor(() => expect(view.getByTestId('parcel-error')).toBeTruthy());
  expect(view.getByText('Could not load this parcel.')).toBeTruthy();
});
