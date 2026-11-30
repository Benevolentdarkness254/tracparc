// Crew assignment tests (RNTL + jest.mock endpoints, NO MSW).
//
// The crew roster belongs to the depot: it decides who drives which vehicle,
// and the server keeps every assignment (retired, never deleted). The screen
// must show the whole roster — including members nobody has assigned — and
// must never offer the action to a role that has no business at the depot.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import CrewScreen from '../../../../app/(app)/crew/index';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';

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

// The identity.role selector decides who may assign; emulate it the same way
// the staff-parcels test does.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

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

const mockedGetCrewAssignments = endpoints.getCrewAssignments as jest.Mock;
const mockedAssignCrewToVehicle = endpoints.assignCrewToVehicle as jest.Mock;
const mockedGetVehicles = endpoints.getVehicles as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockRole: { current: string } = { current: 'depot_handler' };

const vehicles = [
  { id: '1', plate: 'KDA 123A', capacity_kg: '900' },
  { id: '2', plate: 'KDB 456B', capacity_kg: '500' },
];

// Joseph drives a vehicle, Achieng has none yet — the roster lists both.
const assignments = [
  {
    user_id: 2,
    name: 'Joseph Kimani',
    phone: '+254700000002',
    vehicle_id: 1,
    plate: 'KDA 123A',
    assigned_at: '2026-11-30T08:00:00Z',
  },
  {
    user_id: 3,
    name: 'Achieng Otieno',
    phone: '+254700000003',
    vehicle_id: null,
    plate: null,
    assigned_at: null,
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'depot_handler';
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: mockRole.current } }),
  );
  mockedGetCrewAssignments.mockResolvedValue(assignments);
  mockedGetVehicles.mockResolvedValue(vehicles);
  mockedAssignCrewToVehicle.mockResolvedValue(assignments[0]);
});

it('lists the whole crew roster with the vehicle each member drives', async () => {
  const view = await renderWithProviders(<CrewScreen />);
  await waitFor(() => expect(view.getByTestId('crew-list')).toBeTruthy());
  expect(view.getByTestId('crew-row-2')).toBeTruthy();
  expect(view.getByTestId('crew-name-2')).toBeTruthy();
  expect(view.getByText('Joseph Kimani')).toBeTruthy();
  expect(view.getByText('+254700000002')).toBeTruthy();
  expect(view.getByTestId('crew-vehicle-2')).toBeTruthy();
  // The plate shows in the row and in the vehicle picker.
  expect(view.getAllByText(/KDA 123A/).length).toBeGreaterThan(0);
  // A crew member nobody has assigned is still on the roster.
  expect(view.getByTestId('crew-row-3')).toBeTruthy();
  expect(view.getByTestId('crew-vehicle-3')).toBeTruthy();
  expect(view.getByText('Unassigned')).toBeTruthy();
});

it('assigns a crew member to the picked vehicle', async () => {
  const view = await renderWithProviders(<CrewScreen />);
  await waitFor(() => expect(view.getByTestId('crew-list')).toBeTruthy());

  await fireEvent.press(view.getByTestId('crew-vehicle-select-2-trigger'));
  await waitFor(() => expect(view.getByTestId('crew-vehicle-select-2-option-2')).toBeTruthy());
  await fireEvent.press(view.getByTestId('crew-vehicle-select-2-option-2'));
  await fireEvent.press(view.getByTestId('crew-assign-2'));

  await waitFor(() => expect(mockedAssignCrewToVehicle).toHaveBeenCalledWith(2, 2));
});

it('unassigns a crew member by retiring the assignment', async () => {
  const view = await renderWithProviders(<CrewScreen />);
  await waitFor(() => expect(view.getByTestId('crew-list')).toBeTruthy());

  expect(view.getByTestId('crew-unassign-2')).toBeTruthy();
  await fireEvent.press(view.getByTestId('crew-unassign-2'));

  await waitFor(() => expect(mockedAssignCrewToVehicle).toHaveBeenCalledWith(2, null));
  // Nobody to unassign: the action is only offered where there is one.
  expect(view.queryByTestId('crew-unassign-3')).toBeNull();
});

it('keeps roles without depot duties out of the crew roster', async () => {
  mockRole.current = 'vehicle_crew';
  const view = await renderWithProviders(<CrewScreen />);
  expect(view.getByTestId('crew-forbidden')).toBeTruthy();
  expect(view.queryByTestId('crew-list')).toBeNull();
  expect(mockedGetCrewAssignments).not.toHaveBeenCalled();
});
