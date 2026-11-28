// Packet S07 test — read-screen pattern (jest.mock endpoints + RNTL), NO MSW.
// Clone of exemplar A (parcel-detail.test.tsx) adapted to the rates table.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import RatesScreen from '../../../../app/(app)/rates';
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
  endpoints: { getRates: jest.fn() },
}));

const mockedGetRates = endpoints.getRates as jest.Mock;

beforeEach(() => mockedGetRates.mockReset());

it('renders the rate table with destination, size chip and fee', async () => {
  mockedGetRates.mockResolvedValue([
    { destination: 'Kigali', size_class: 'small', fee: 450 },
    { destination: 'Butare', size_class: 'large', fee: 800 },
  ]);
  const view = await renderWithProviders(<RatesScreen />);
  await waitFor(() => expect(view.getByTestId('rates-list')).toBeTruthy());
  expect(view.getByTestId('rate-row-0')).toBeTruthy();
  expect(view.getByTestId('rate-row-1')).toBeTruthy();
  expect(view.getByText('Kigali')).toBeTruthy();
  expect(view.getByText('small')).toBeTruthy();
  expect(view.getByText('KES 450')).toBeTruthy();
  expect(view.getByText('KES 800')).toBeTruthy();
});

it('shows an empty state when there are no rates', async () => {
  mockedGetRates.mockResolvedValue([]);
  const view = await renderWithProviders(<RatesScreen />);
  await waitFor(() => expect(view.getByTestId('rates-empty')).toBeTruthy());
  expect(view.getByText('No rates yet')).toBeTruthy();
});

it('shows an error state with a labelled retry button when the request fails', async () => {
  mockedGetRates.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<RatesScreen />);
  await waitFor(() => expect(view.getByTestId('rates-retry')).toBeTruthy());
  expect(view.getByText('Could not load rates.')).toBeTruthy();
  expect(view.getByLabelText('Try again')).toBeTruthy();
  fireEvent.press(view.getByTestId('rates-retry'));
  await waitFor(() => expect(mockedGetRates).toHaveBeenCalledTimes(2));
});
