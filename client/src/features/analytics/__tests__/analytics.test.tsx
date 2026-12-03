// Packet S12 test — read-screen pattern (jest.mock endpoints + RNTL), NO MSW.
// Clone of rates-screen.test.tsx / loyalty-screen.test.tsx adapted to analytics.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import AnalyticsScreen from '../../../../app/(app)/analytics';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';
import type { Analytics } from '../../../lib/api/endpoints';

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: { getAnalytics: jest.fn() },
}));

// authStore imports the secure token store; keep it memory-only under Jest.
jest.mock('expo-secure-store', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const mockedGetAnalytics = endpoints.getAnalytics as jest.Mock;

// Analytics is role-gated; seed the derived identity store so the dashboard
// renders. The gate itself mirrors the server's ops+observer-only 403.
function signInAs(role: string) {
  useAuthStore.setState({
    identity: { userId: '1', saccoId: '1', role, scope: 'tenant' },
    claims: null,
    status: 'authenticated',
  });
}

beforeEach(() => {
  mockedGetAnalytics.mockReset();
  signInAs('observer');
});

const analyticsPayload: Analytics = {
  tiles: {
    parcels_total: 120,
    parcels_7d: 25,
    charges_7d_kes: 12500,
    payment_confirmed_rate: 0.8,
    open_complaints: 3,
  },
  complaints_by_status: { open: 3, closed: 10 },
  complaints_by_issue: { late: 4, damaged: 2 },
  avg_resolution_hours: 18.5,
  repeat_customer_rate: 0.4,
  tier_distribution: { standard: 50, silver: 20, gold: 5 },
  volume_by_destination: [
    { destination: 'Kigali', parcels: 40 },
    { destination: 'Butare', parcels: 15 },
  ],
};

it('renders the tiles, breakdowns, service stats and destination volume', async () => {
  mockedGetAnalytics.mockResolvedValue(analyticsPayload);
  const view = await renderWithProviders(<AnalyticsScreen />);
  await waitFor(() => expect(view.getByTestId('analytics-tile-parcels_total')).toBeTruthy());

  // Headline tiles: counts raw, charges as KES, rates as %.
  expect(view.getByTestId('analytics-tile-parcels_total')).toBeTruthy();
  expect(view.getByTestId('analytics-tile-parcels_7d')).toBeTruthy();
  expect(view.getByTestId('analytics-tile-charges_7d_kes')).toBeTruthy();
  expect(view.getByTestId('analytics-tile-payment_confirmed_rate')).toBeTruthy();
  expect(view.getByTestId('analytics-tile-open_complaints')).toBeTruthy();
  expect(view.getByText('120')).toBeTruthy();
  expect(view.getByText('KES 12500')).toBeTruthy();
  expect(view.getByText('80%')).toBeTruthy();

  // Breakdown tables (record maps).
  expect(view.getByTestId('analytics-breakdown-complaints_by_status')).toBeTruthy();
  expect(view.getByTestId('analytics-breakdown-complaints_by_issue')).toBeTruthy();
  expect(view.getByTestId('analytics-breakdown-tier_distribution')).toBeTruthy();

  // Scalar rows.
  expect(view.getByTestId('analytics-stat-avg_resolution_hours')).toBeTruthy();
  expect(view.getByTestId('analytics-stat-repeat_customer_rate')).toBeTruthy();
  expect(view.getByText('18.5 hours')).toBeTruthy();
  expect(view.getByText('40%')).toBeTruthy();

  // Volume list.
  expect(view.getByTestId('analytics-volume')).toBeTruthy();
  expect(view.getByText('Kigali')).toBeTruthy();
  expect(view.getByText('40')).toBeTruthy();
});

it('shows an error state with a labelled retry button when the request fails', async () => {
  // Ops managers pass the same gate as observers.
  signInAs('parcel_ops_manager');
  mockedGetAnalytics.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<AnalyticsScreen />);
  await waitFor(() => expect(view.getByTestId('analytics-retry')).toBeTruthy());
  expect(view.getByText('Could not load analytics.')).toBeTruthy();
  expect(view.getByLabelText('Try again')).toBeTruthy();
  fireEvent.press(view.getByTestId('analytics-retry'));
  await waitFor(() => expect(mockedGetAnalytics).toHaveBeenCalledTimes(2));
});
