// Depot manifest tests (RNTL + jest.mock endpoints, NO MSW).
//
// The manifest is the depot counter's hand-over: only depot staff may load a
// vehicle, and the server's state machine accepts a dispatch only after the
// parcel's ID was issued. The screen mirrors both rules, so these tests assert
// that the crew is kept out and that an unfinished parcel is never offered
// for dispatch.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import ManifestScreen from '../../../../app/(app)/parcels/manifest';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';
import { captureCustody } from '../../../lib/custody/capture';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: jest.fn(() => ({})),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getCrewAssignments: jest.fn(),
    assignCrewToVehicle: jest.fn(),
    getVehicleManifest: jest.fn(),
    getVehicles: jest.fn(),
    getDepots: jest.fn(),
    getDepotParcels: jest.fn(),
    getVehicleParcels: jest.fn(),
    getMyParcels: jest.fn(),
    getParcel: jest.fn(),
  },
}));

// The identity.role selector decides who may dispatch; emulate it the same
// way the staff-parcels test does.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

// The dispatch is queued on the device by the outbox; the capture bridge is
// stubbed so the test never opens a database.
jest.mock('../../../lib/custody/capture', () => ({
  captureCustody: jest.fn(),
  rememberParcel: jest.fn(),
  forgetParcels: jest.fn(),
}));

jest.mock('../../../lib/sync/syncService', () => ({
  useSyncStore: jest.fn((selector: (s: unknown) => unknown) => selector({ run: jest.fn() })),
}));

// Paper's Menu measures the anchor before it can open, which never settles
// under jest — the menu is flattened to a plain View, like the FlashList
// mock in the staff-parcels suite.
jest.mock('react-native-paper', () => {
  const actual = jest.requireActual('react-native-paper');
  const ReactLocal = require('react');
  const { View } = require('react-native');
  const MockMenu = ({ anchor, children, visible }: any) =>
    ReactLocal.createElement(
      View,
      null,
      anchor,
      visible ? ReactLocal.createElement(View, null, children) : null,
    );
  MockMenu.Item = actual.Menu.Item;
  return { ...actual, Menu: MockMenu };
});

const mockedGetVehicles = endpoints.getVehicles as jest.Mock;
const mockedGetDepots = endpoints.getDepots as jest.Mock;
const mockedGetDepotParcels = endpoints.getDepotParcels as jest.Mock;
const mockedGetVehicleManifest = endpoints.getVehicleManifest as jest.Mock;
const mockedCapture = captureCustody as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockRole: { current: string } = { current: 'depot_handler' };

const vehicles = [
  { id: '1', plate: 'KDA 123A', capacity_kg: '900' },
  { id: '2', plate: 'KDB 456B', capacity_kg: '500' },
];
const depots = [{ id: '1', name: 'Nairobi' }];

// The ready parcel has its ID; the other one is still waiting for price,
// payment and the ID at the counter.
const depotParcels = [
  {
    id: 1,
    code: 'TP-0001',
    status: 'with_vehicle',
    last_event: 'id_issued',
    created_at: '2026-11-30T07:00:00Z',
  },
  {
    id: 2,
    code: 'TP-0002',
    status: 'registered',
    last_event: 'registered',
    created_at: '2026-11-30T07:30:00Z',
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'depot_handler';
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: mockRole.current } }),
  );
  mockedGetVehicles.mockResolvedValue(vehicles);
  mockedGetDepots.mockResolvedValue(depots);
  mockedGetDepotParcels.mockResolvedValue(depotParcels);
  mockedGetVehicleManifest.mockResolvedValue({
    vehicle_id: 1,
    parcels: [
      {
        id: 5,
        code: 'TP-0005',
        last_handoff_depot: 'Nairobi',
        last_handoff_at: '2026-11-30T08:00:00Z',
      },
    ],
  });
  mockedCapture.mockResolvedValue('uuid-1234-5678');
});

it('shows the manifest to depot staff', async () => {
  const view = await renderWithProviders(<ManifestScreen />);
  await waitFor(() => expect(view.getByTestId('manifest-vehicle')).toBeTruthy());
  expect(view.getByTestId('manifest-depot')).toBeTruthy();
  expect(view.getByTestId('manifest-list')).toBeTruthy();
  expect(view.queryByTestId('manifest-forbidden')).toBeNull();
});

it('keeps the vehicle crew out of the manifest', async () => {
  mockRole.current = 'vehicle_crew';
  const view = await renderWithProviders(<ManifestScreen />);
  expect(view.getByTestId('manifest-forbidden')).toBeTruthy();
  expect(view.queryByTestId('manifest-vehicle')).toBeNull();
  expect(view.queryByTestId('manifest-list')).toBeNull();
  expect(mockedGetDepotParcels).not.toHaveBeenCalled();
});

it('offers only the parcels whose ID was issued for dispatch', async () => {
  const view = await renderWithProviders(<ManifestScreen />);
  await waitFor(() => expect(view.getByTestId('manifest-list')).toBeTruthy());
  expect(view.getByTestId('manifest-depot-code-1')).toBeTruthy();
  expect(view.getByTestId('manifest-pick-1')).toBeTruthy();
  // The parcel still missing price, payment and ID is listed, not offered.
  expect(view.getByTestId('manifest-depot-code-2')).toBeTruthy();
  expect(view.queryByTestId('manifest-pick-2')).toBeNull();
  expect(view.getByText('Not ready — finish price, payment and ID first')).toBeTruthy();
});

it('queues the dispatch on the device and confirms it', async () => {
  const view = await renderWithProviders(<ManifestScreen />);
  await waitFor(() => expect(view.getByTestId('manifest-list')).toBeTruthy());

  await fireEvent.press(view.getByTestId('manifest-vehicle-trigger'));
  await waitFor(() => expect(view.getByTestId('manifest-vehicle-option-1')).toBeTruthy());
  await fireEvent.press(view.getByTestId('manifest-vehicle-option-1'));

  await fireEvent.press(view.getByTestId('manifest-depot-trigger'));
  await waitFor(() => expect(view.getByTestId('manifest-depot-option-Nairobi')).toBeTruthy());
  await fireEvent.press(view.getByTestId('manifest-depot-option-Nairobi'));

  await fireEvent.press(view.getByTestId('manifest-pick-1'));
  // Expo's native button label is not an RN <Text> node: assert its
  // accessible name (set on the Host) instead.
  expect(view.getByLabelText('Dispatch 1 parcels')).toBeTruthy();

  await fireEvent.press(view.getByTestId('manifest-dispatch'));
  await waitFor(() => expect(view.getByTestId('manifest-saved')).toBeTruthy());
  expect(mockedCapture).toHaveBeenCalledWith({
    parcelCode: 'TP-0001',
    eventType: 'dispatched',
    payload: { vehicle_id: 1, depot: 'Nairobi' },
  });
  expect(view.getByText('1 parcels saved on device')).toBeTruthy();
});

it('lists what is already on the vehicle', async () => {
  const view = await renderWithProviders(<ManifestScreen />);
  await waitFor(() => expect(view.getByTestId('manifest-list')).toBeTruthy());

  await fireEvent.press(view.getByTestId('manifest-vehicle-trigger'));
  await waitFor(() => expect(view.getByTestId('manifest-vehicle-option-1')).toBeTruthy());
  await fireEvent.press(view.getByTestId('manifest-vehicle-option-1'));

  await waitFor(() => expect(view.getByTestId('manifest-onboard-row-5')).toBeTruthy());
  expect(view.getByTestId('manifest-onboard-code-5')).toBeTruthy();
  expect(view.getByText('TP-0005')).toBeTruthy();
  expect(mockedGetVehicleManifest).toHaveBeenCalledWith(1);
});
