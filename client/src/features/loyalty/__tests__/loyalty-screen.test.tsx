// Packet S09 test — read-screen pattern (jest.mock endpoints + RNTL), NO MSW.
// Clone of exemplar A (parcel-detail.test.tsx) adapted to the loyalty view.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import LoyaltyScreen from '../../../../app/(app)/loyalty';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';

// FlashList relies on native layout measurement; render rows directly under RNTL.
jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    FlashList: ({ data, renderItem, testID }: any) =>
      React.createElement(
        View,
        { testID },
        ...(data ?? []).map((item: unknown, index: number) =>
          React.createElement(
            React.Fragment,
            { key: index },
            renderItem({ item, index }),
          ),
        ),
      ),
  };
});

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: { getMyLoyalty: jest.fn() },
}));

const mockedGetMyLoyalty = endpoints.getMyLoyalty as jest.Mock;

beforeEach(() => mockedGetMyLoyalty.mockReset());

const loyaltyPayload = {
  points: 130,
  tier: 'silver',
  discount_pct: 5,
  delivered_parcels_90d: 13,
  window_days: 90,
  points_per_delivery: 10,
  entries: [
    { delta: 10, reason: 'parcel delivered: TP-TEST01', created_at: '2026-11-17T08:00:00Z' },
    { delta: 10, reason: 'parcel delivered: TP-TEST02', created_at: '2026-11-16T08:00:00Z' },
  ],
  next_tier: { tier: 'gold', min_parcels: 20, parcels_to_go: 7 },
};

it('renders points, tier, discount, progress and the points ledger', async () => {
  mockedGetMyLoyalty.mockResolvedValue(loyaltyPayload);
  const view = await renderWithProviders(<LoyaltyScreen />);
  await waitFor(() => expect(view.getByTestId('loyalty-points')).toBeTruthy());
  expect(view.getByTestId('loyalty-progress')).toBeTruthy();
  expect(view.getByLabelText('7 parcels to go')).toBeTruthy();
  expect(view.getByTestId('loyalty-ledger')).toBeTruthy();
  expect(view.getByText('130 points')).toBeTruthy();
  expect(view.getByText('silver')).toBeTruthy();
  expect(view.getByText('5% discount')).toBeTruthy();
  expect(view.getAllByText('+10').length).toBe(2);
  expect(view.getByText('parcel delivered: TP-TEST01')).toBeTruthy();
});

it('shows an empty ledger state when there are no entries', async () => {
  // A server that serialises a nil slice as null must not crash the screen.
  mockedGetMyLoyalty.mockResolvedValue({ ...loyaltyPayload, entries: null });
  const view = await renderWithProviders(<LoyaltyScreen />);
  await waitFor(() => expect(view.getByTestId('loyalty-ledger-empty')).toBeTruthy());
});

it('hides the progress bar at the top tier', async () => {
  mockedGetMyLoyalty.mockResolvedValue({ ...loyaltyPayload, next_tier: undefined });
  const view = await renderWithProviders(<LoyaltyScreen />);
  await waitFor(() => expect(view.getByTestId('loyalty-points')).toBeTruthy());
  expect(view.queryByTestId('loyalty-progress')).toBeNull();
});

it('shows an error state with a labelled retry button when the request fails', async () => {
  mockedGetMyLoyalty.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<LoyaltyScreen />);
  await waitFor(() => expect(view.getByTestId('loyalty-retry')).toBeTruthy());
  expect(view.getByText('Could not load rewards.')).toBeTruthy();
  expect(view.getByLabelText('Try again')).toBeTruthy();
  fireEvent.press(view.getByTestId('loyalty-retry'));
  await waitFor(() => expect(mockedGetMyLoyalty).toHaveBeenCalledTimes(2));
});
