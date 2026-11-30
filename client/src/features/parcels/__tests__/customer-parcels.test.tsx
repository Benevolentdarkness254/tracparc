// A customer is often BOTH sides of the courier: they send a parcel to
// someone AND receive another from someone else. The list must show both
// groups, name the counterpart, and the customer must be able to open and
// track either one — through the ownership door, which accepts sender OR
// recipient.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import ParcelsScreen from '../../../../app/(app)/parcels/index';
import ParcelDetailScreen from '../../../../app/(app)/parcels/[code]';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';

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

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(() => ({ code: 'TP-SENT01' })),
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getMyParcels: jest.fn(),
    getMyParcel: jest.fn(),
    getParcel: jest.fn(),
    getTracking: jest.fn(),
  },
}));

jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

jest.mock('../../../lib/custody/capture', () => ({ rememberParcel: jest.fn() }));

const mockedGetMyParcels = endpoints.getMyParcels as jest.Mock;
const mockedGetMyParcel = endpoints.getMyParcel as jest.Mock;
const mockedGetParcel = endpoints.getParcel as jest.Mock;
const mockedGetTracking = endpoints.getTracking as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockRole: { current: string } = { current: 'sender' };

// The parcel the customer SENT.
const sentParcel = {
  id: 3,
  code: 'TP-SENT01',
  my_role: 'sender' as const,
  other_name: 'Njeri Mwangi',
  origin: 'Nairobi',
  destination: 'Kisumu',
  status: 'in_transit',
  last_event: 'in_transit',
  created_at: '2026-11-17T08:00:00Z',
};

// The parcel sent TO the customer.
const receivedParcel = {
  id: 4,
  code: 'TP-TO-ME01',
  my_role: 'recipient' as const,
  other_name: 'Otieno Brian',
  origin: 'Nairobi',
  destination: 'Kisumu',
  status: 'at_depot',
  last_event: 'arrived',
  created_at: '2026-11-18T08:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'sender';
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: mockRole.current } }),
  );
  mockedGetMyParcels.mockResolvedValue([sentParcel, receivedParcel]);
  mockedGetMyParcel.mockResolvedValue({
    code: 'TP-SENT01',
    status: 'in_transit',
    last_event: 'in_transit',
    timeline: [{ event_type: 'registered', at: '2026-11-17T08:00:00Z' }],
  });
  mockedGetParcel.mockResolvedValue({
    id: 3,
    code: 'TP-SENT01',
    status: 'in_transit',
    last_event: 'in_transit',
    timeline: [],
  });
  mockedGetTracking.mockResolvedValue({
    code: 'TP-SENT01',
    tracking: {
      milestones: ['Nairobi'],
      index: 0,
      label: 'Nairobi',
      gps: { lat: -0.303099, lon: 36.080025, recorded_at: '2026-11-30T08:00:00Z' },
      gps_stale: false,
      location_source: 'milestone+gps',
    },
  });
});

it('lists the parcels the customer sent and the ones sent to them', async () => {
  const view = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(view.getByTestId('my-parcels-list')).toBeTruthy());
  expect(view.getByText('Sent to Njeri Mwangi')).toBeTruthy();
  expect(view.getByText('From Otieno Brian')).toBeTruthy();
  expect(view.getAllByText('Nairobi → Kisumu').length).toBe(2);
});

it('splits the list into the parcels sent and the parcels to me', async () => {
  const view = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(view.getByTestId('my-parcels-list')).toBeTruthy());

  // fireEvent.press is async in RNTL v14 — without the await the state
  // update lands outside act() and the list never re-renders.
  await fireEvent.press(view.getByTestId('my-parcels-filter-sent'));
  expect(view.getByText('TP-SENT01')).toBeTruthy();
  expect(view.queryByText('TP-TO-ME01')).toBeNull();

  await fireEvent.press(view.getByTestId('my-parcels-filter-received'));
  expect(view.getByText('TP-TO-ME01')).toBeTruthy();
  expect(view.queryByText('TP-SENT01')).toBeNull();

  await fireEvent.press(view.getByTestId('my-parcels-filter-all'));
  expect(view.getByText('TP-SENT01')).toBeTruthy();
  expect(view.getByText('TP-TO-ME01')).toBeTruthy();
});

it('opens a customer parcel through the ownership door, never the staff one', async () => {
  const view = await renderWithProviders(<ParcelDetailScreen />);
  await waitFor(() => expect(view.getByTestId('parcel-content')).toBeTruthy());
  expect(mockedGetMyParcel).toHaveBeenCalledWith('TP-SENT01');
  expect(mockedGetParcel).not.toHaveBeenCalled();
  // Tracking still works for the customer's own parcel.
  expect(view.getByTestId('parcel-map')).toBeTruthy();
});

it('keeps the staff door for staff', async () => {
  mockRole.current = 'depot_handler';
  const view = await renderWithProviders(<ParcelDetailScreen />);
  await waitFor(() => expect(view.getByTestId('parcel-content')).toBeTruthy());
  expect(mockedGetParcel).toHaveBeenCalled();
  expect(mockedGetMyParcel).not.toHaveBeenCalled();
});
