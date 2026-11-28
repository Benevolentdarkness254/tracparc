// Exemplar B test — write/offline capture pattern. Verifies the event is queued
// through captureCustody() (never a direct API call) and saved feedback appears.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import CustodyCaptureScreen from '../../../../app/(app)/custody/[code]';
import { renderWithProviders } from '../../../test/render';
import { captureCustody } from '../../../lib/custody/capture';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ code: 'TP-TEST01' }),
  useRouter: () => ({ back: jest.fn() }),
}));
jest.mock('../../../lib/custody/capture', () => ({ captureCustody: jest.fn() }));

const mockedCapture = captureCustody as jest.Mock;

beforeEach(() => mockedCapture.mockReset());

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
