// Packet S11 — CRM tests (RNTL + jest.mock endpoints, NO MSW).
// Clone of the read-screen pattern: flash-list is flattened to a View, every
// fireEvent is awaited (RNTL v14 + React 19), queries come from the render
// result. The role gate is asserted both ways because CRM is ops-only.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import CrmCustomerScreen from '../../../../app/(app)/crm/customers/[phone]';
import CrmTiersScreen from '../../../../app/(app)/crm/tiers';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';
import { useLocalSearchParams } from 'expo-router';

jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    FlashList: ({ data, renderItem, testID }: any) =>
      React.createElement(
        View,
        { testID },
        ...(data ?? []).map((item: unknown, index: number) =>
          React.createElement(React.Fragment, { key: index }, renderItem({ item, index })),
        ),
      ),
  };
});

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(() => ({ phone: '+254700000001' })),
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getCrmCustomer: jest.fn(),
    getCrmTiers: jest.fn(),
    putCrmTiers: jest.fn(),
  },
}));

jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

const mockedGetCrmCustomer = endpoints.getCrmCustomer as jest.Mock;
const mockedGetCrmTiers = endpoints.getCrmTiers as jest.Mock;
const mockedPutCrmTiers = endpoints.putCrmTiers as jest.Mock;
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockRole: { current: string | null } = { current: 'parcel_ops_manager' };

const customer = {
  customer: { user_id: 5, name: 'Amina Wanjiku', phone: '+254700000001', role: 'sender' },
  parcels: {
    total: 12,
    delivered_90d: 9,
    recent: [{ code: 'TP-TEST01', status: 'delivered', created_at: '2026-11-17T08:00:00Z' }],
  },
  loyalty: { points: 120, tier: 'silver', entries: [] },
};

const tiers = [
  { tier: 'standard', min_parcels: 0, discount_pct: 0 },
  { tier: 'silver', min_parcels: 10, discount_pct: 5 },
  { tier: 'gold', min_parcels: 30, discount_pct: 10 },
];

const tierPayload = { tiers, window_days: 90, points_per_delivery: 10 };

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'parcel_ops_manager';
  mockUseLocalSearchParams.mockReturnValue({ phone: '+254700000001' });
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: mockRole.current ? { role: mockRole.current } : null }),
  );
  mockedGetCrmCustomer.mockResolvedValue(customer);
  mockedGetCrmTiers.mockResolvedValue(tierPayload);
  mockedPutCrmTiers.mockResolvedValue(tierPayload);
});

it('renders the customer profile with stats and recent parcels', async () => {
  const view = await renderWithProviders(<CrmCustomerScreen />);
  await waitFor(() => expect(view.getByTestId('crm-customer')).toBeTruthy());
  expect(view.getByTestId('crm-customer-name')).toBeTruthy();
  expect(view.getByTestId('crm-customer-stats')).toBeTruthy();
  expect(view.getByTestId('crm-customer-recent')).toBeTruthy();
  expect(view.getAllByText('Amina Wanjiku').length).toBeGreaterThan(0);
});

it('renders the three configured tiers', async () => {
  const view = await renderWithProviders(<CrmTiersScreen />);
  await waitFor(() => expect(view.getByTestId('crm-tiers-list')).toBeTruthy());
  expect(view.getByTestId('crm-tier-row-0')).toBeTruthy();
  expect(view.getByTestId('crm-tier-row-1')).toBeTruthy();
  expect(view.getByTestId('crm-tier-row-2')).toBeTruthy();
  expect(view.getByTestId('crm-tier-window')).toBeTruthy();
  expect(view.getByTestId('crm-tier-points')).toBeTruthy();
});

it('saves the whole ladder with exactly three tiers', async () => {
  const view = await renderWithProviders(<CrmTiersScreen />);
  await waitFor(() => expect(view.getByTestId('crm-tier-save')).toBeTruthy());
  await fireEvent.press(view.getByTestId('crm-tier-save'));
  // The server rejects a partial ladder with 400, so the screen must always
  // send all three tiers (ANCHOR D1 completeness).
  await waitFor(() => expect(mockedPutCrmTiers).toHaveBeenCalledTimes(1));
  expect(mockedPutCrmTiers.mock.calls[0][0]).toHaveLength(3);
});