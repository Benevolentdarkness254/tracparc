// Exemplar B test — write/offline capture pattern. Verifies the event is queued
// through captureCustody() (never a direct API call) and saved feedback appears.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import CustodyCaptureScreen from '../../../../app/(app)/custody/[code]';
import { renderWithProviders } from '../../../test/render';
import { captureCustody } from '../../../lib/custody/capture';
import { useAuthStore } from '../../../lib/auth/authStore';
import { endpoints } from '../../../lib/api/endpoints';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ code: 'TP-TEST01' }),
  useRouter: () => ({ back: jest.fn() }),
}));
jest.mock('../../../lib/custody/capture', () => ({ captureCustody: jest.fn() }));
// The form set follows the caller's role; emulate the identity selector.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));
// The depot and vehicle pickers read the registry mirrors.
jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: { getVehicles: jest.fn(), getDepots: jest.fn() },
}));

const mockedCapture = captureCustody as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;
const mockedGetVehicles = endpoints.getVehicles as jest.Mock;
const mockedGetDepots = endpoints.getDepots as jest.Mock;

beforeEach(() => {
  mockedCapture.mockReset();
  mockedGetVehicles.mockReset();
  mockedGetDepots.mockReset();
  mockedGetVehicles.mockResolvedValue([{ id: '1', plate: 'KDA 123A', capacity_kg: '900' }]);
  mockedGetDepots.mockResolvedValue([{ id: '1', name: 'Nairobi' }]);
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) => selector({ identity: null }));
});

it('queues a price_confirmed event through the outbox bridge', async () => {
  mockedCapture.mockResolvedValue('uuid-1234-5678');
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  await fireEvent.changeText(view.getByTestId('custody-size_class-input'), 'small');
  await fireEvent.changeText(view.getByTestId('custody-charge-input'), '450');
  await fireEvent.press(view.getByTestId('custody-save'));
  await waitFor(() => expect(mockedCapture).toHaveBeenCalledTimes(1));
  expect(mockedCapture).toHaveBeenCalledWith({
    parcelCode: 'TP-TEST01',
    eventType: 'price_confirmed',
    payload: { size_class: 'small', charge: 450 },
  });
  await waitFor(() => expect(view.getByTestId('custody-saved')).toBeTruthy());
  expect(view.getByText(/Saved on device/)).toBeTruthy();
});

it('blocks an incomplete form before queuing', async () => {
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  await fireEvent.press(view.getByTestId('custody-save'));
  await waitFor(() => expect(view.getByTestId('custody-error')).toBeTruthy());
  expect(mockedCapture).not.toHaveBeenCalled();
});

it('offers the crew only the events they may originate', async () => {
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: 'vehicle_crew' } }),
  );
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  // The journey — the crew's own work.
  expect(view.getByTestId('event-option-in_transit')).toBeTruthy();
  expect(view.getByTestId('event-option-arrived')).toBeTruthy();
  // The dispatch is the depot counter's hand-over, so the crew never records it.
  expect(view.queryByTestId('event-option-dispatched')).toBeNull();
  // The counter's forms belong to the depot, not the crew.
  expect(view.queryByTestId('event-option-price_confirmed')).toBeNull();
  expect(view.queryByTestId('event-option-payment_confirmed')).toBeNull();
  expect(view.queryByTestId('event-option-id_issued')).toBeNull();
  expect(view.queryByTestId('event-option-released')).toBeNull();
});

it('offers the depot handler the counter forms', async () => {
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: 'depot_handler' } }),
  );
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  expect(view.getByTestId('event-option-price_confirmed')).toBeTruthy();
  expect(view.getByTestId('event-option-released')).toBeTruthy();
  expect(view.getByTestId('event-option-dispatched')).toBeTruthy();
  // In transit is the crew's event only.
  expect(view.queryByTestId('event-option-in_transit')).toBeNull();
});

it('keeps customers out of the custody form', async () => {
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: 'sender' } }),
  );
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  expect(view.getByTestId('custody-capture-forbidden')).toBeTruthy();
  expect(view.queryByTestId('custody-save')).toBeNull();
});

it('picks the hand-over vehicle and origin depot from the registries', async () => {
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: 'depot_handler' } }),
  );
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  await fireEvent.press(view.getByTestId('event-option-dispatched'));
  await waitFor(() => expect(view.getByTestId('custody-vehicle_id-trigger')).toBeTruthy());
  expect(view.getByTestId('custody-depot-trigger')).toBeTruthy();
});

it('keeps the depot field typeable while the registry is empty', async () => {
  // The server accepts any depot name until the registry is imported, so an
  // un-imported registry must not strand the counter.
  mockedGetDepots.mockResolvedValue([]);
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { role: 'depot_handler' } }),
  );
  const view = await renderWithProviders(<CustodyCaptureScreen />);
  await fireEvent.press(view.getByTestId('event-option-dispatched'));
  await waitFor(() => expect(view.getByTestId('custody-depot-input')).toBeTruthy());
  expect(view.queryByTestId('custody-depot-trigger')).toBeNull();
});
