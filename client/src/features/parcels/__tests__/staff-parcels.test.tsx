// Staff parcel scope tests (RNTL + jest.mock endpoints, NO MSW).
//
// The Parcels tab and the Capture tab are role-shaped: a crew member works the
// parcels on their vehicle and never creates one, a depot handler works the
// counter queue and registers new parcels, a customer sees their own parcels.
// The server scopes the lists; these tests assert the client never widens them
// and never offers an action the API would refuse.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import ParcelsScreen from '../../../../app/(app)/parcels/index';
import RegisterParcelScreen from '../../../../app/(app)/parcels/register';
import CustodyLanding from '../../../../app/(app)/custody/index';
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
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(() => ({})),
  useRouter: () => ({ back: jest.fn(), push: mockPush, replace: mockReplace }),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getMyParcels: jest.fn(),
    getVehicleParcels: jest.fn(),
    getDepotParcels: jest.fn(),
    getParcel: jest.fn(),
    registerParcel: jest.fn(),
    getRoutes: jest.fn(),
  },
}));

// The identity.role selector is what chooses the screen; emulate it the same
// way the complaints test does.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

// The capture screen only needs the code→id cache; the outbox (and with it
// SQLite) is not exercised here.
jest.mock('../../../lib/custody/capture', () => ({
  rememberParcel: jest.fn(),
  captureCustody: jest.fn(),
  forgetParcels: jest.fn(),
}));

// The register screen flushes the outbox after a booking; the store is stubbed
// so the test never opens a database.
jest.mock('../../../lib/sync/syncService', () => ({
  useSyncStore: jest.fn((selector: (s: unknown) => unknown) => selector({ run: jest.fn() })),
}));

const mockedGetMyParcels = endpoints.getMyParcels as jest.Mock;
const mockedGetVehicleParcels = endpoints.getVehicleParcels as jest.Mock;
const mockedGetDepotParcels = endpoints.getDepotParcels as jest.Mock;
const mockedGetParcel = endpoints.getParcel as jest.Mock;
const mockedGetRoutes = endpoints.getRoutes as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockRole: { current: string } = { current: 'vehicle_crew' };

const myParcel = {
  id: 3,
  code: 'TP-CUSTOMER1',
  my_role: 'sender' as const,
  status: 'registered',
  last_event: 'registered',
  created_at: '2026-11-17T08:00:00Z',
};

const staffParcel = {
  id: 7,
  code: 'TP-TEST01',
  status: 'with_vehicle',
  last_event: 'dispatched',
  last_event_at: '2026-11-17T09:00:00Z',
  created_at: '2026-11-17T08:00:00Z',
  vehicle_id: 1,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'vehicle_crew';
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: mockRole.current } }),
  );
  mockedGetMyParcels.mockResolvedValue([myParcel]);
  mockedGetVehicleParcels.mockResolvedValue({ vehicle_id: 1, parcels: [staffParcel] });
  mockedGetDepotParcels.mockResolvedValue([{ ...staffParcel, status: 'at_depot', vehicle_id: null }]);
  mockedGetParcel.mockResolvedValue({
    id: 7,
    code: 'TP-TEST01',
    status: 'with_vehicle',
    last_event: 'dispatched',
    timeline: [],
  });
  mockedGetRoutes.mockResolvedValue([]);
});

it('shows the crew only the parcels on their vehicle', async () => {
  const view = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(view.getByTestId('staff-parcels')).toBeTruthy());
  expect(view.getByTestId('staff-parcels-list')).toBeTruthy();
  expect(view.getByTestId('staff-parcel-code-7')).toBeTruthy();
  expect(view.getByText('TP-TEST01')).toBeTruthy();
  // The crew never creates a parcel.
  expect(view.queryByTestId('staff-parcels-new')).toBeNull();
  // And never the customer's list.
  expect(view.queryByTestId('my-parcels')).toBeNull();
  expect(mockedGetVehicleParcels).toHaveBeenCalled();
  expect(mockedGetDepotParcels).not.toHaveBeenCalled();
});

it('shows the depot handler the counter queue with a register action', async () => {
  mockRole.current = 'depot_handler';
  const view = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(view.getByTestId('staff-parcels')).toBeTruthy());
  expect(view.getByTestId('staff-parcels-new')).toBeTruthy();
  expect(mockedGetDepotParcels).toHaveBeenCalled();
  expect(mockedGetVehicleParcels).not.toHaveBeenCalled();
});

it('leaves the customer parcel list alone', async () => {
  mockRole.current = 'sender';
  const view = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(view.getByTestId('my-parcels')).toBeTruthy());
  expect(view.queryByTestId('staff-parcels')).toBeNull();
  expect(mockedGetMyParcels).toHaveBeenCalled();
});

it('blocks the crew from the register screen', async () => {
  const view = await renderWithProviders(<RegisterParcelScreen />);
  await waitFor(() => expect(view.getByTestId('register-blocked')).toBeTruthy());
  expect(view.queryByTestId('register-submit')).toBeNull();
});

it('lands the capture flow on the parcels in scope', async () => {
  const view = await renderWithProviders(<CustodyLanding />);
  await waitFor(() => expect(view.getByTestId('custody-landing')).toBeTruthy());
  expect(view.getByTestId('capture-code')).toBeTruthy();
  expect(view.getByTestId('capture-parcel-row-7')).toBeTruthy();
  await fireEvent.press(view.getByTestId('capture-parcel-row-7'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/custody/[code]',
    params: { code: 'TP-TEST01' },
  });
});

it('opens a capture from a typed parcel code', async () => {
  const view = await renderWithProviders(<CustodyLanding />);
  await waitFor(() => expect(view.getByTestId('custody-landing')).toBeTruthy());
  await fireEvent.changeText(view.getByTestId('capture-code-input'), 'TP-TEST01');
  await fireEvent.press(view.getByTestId('capture-open'));
  await waitFor(() => expect(mockedGetParcel).toHaveBeenCalledWith('TP-TEST01'));
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/custody/[code]',
      params: { code: 'TP-TEST01' },
    }),
  );
});

it('keeps non-staff out of the capture flow', async () => {
  mockRole.current = 'sender';
  const view = await renderWithProviders(<CustodyLanding />);
  await waitFor(() => expect(view.getByTestId('custody-landing-forbidden')).toBeTruthy());
  expect(mockedGetVehicleParcels).not.toHaveBeenCalled();
  expect(mockedGetDepotParcels).not.toHaveBeenCalled();
});

it('tells a crew member without a truck why their load is empty', async () => {
  // The roster decides which vehicle a crew member drives (D12): no truck, no
  // load — and the depot is the one who has to fix it.
  mockedGetVehicleParcels.mockResolvedValue({ vehicle_id: null, parcels: [] });
  const view = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(view.getByTestId('staff-parcels-no-vehicle')).toBeTruthy());
  expect(view.getByText(/no vehicle assigned/)).toBeTruthy();
  expect(view.queryByTestId('staff-parcels-list')).toBeNull();
});

it('offers the depot the vehicle load, never the crew', async () => {
  mockRole.current = 'depot_handler';
  const depotView = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(depotView.getByTestId('staff-parcels-manifest')).toBeTruthy());
  await fireEvent.press(depotView.getByTestId('staff-parcels-manifest'));
  expect(mockPush).toHaveBeenCalledWith('/parcels/manifest');

  mockRole.current = 'vehicle_crew';
  const crewView = await renderWithProviders(<ParcelsScreen />);
  await waitFor(() => expect(crewView.getByTestId('staff-parcels')).toBeTruthy());
  expect(crewView.queryByTestId('staff-parcels-manifest')).toBeNull();
});
