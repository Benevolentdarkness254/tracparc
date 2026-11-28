// Packet S13 test — read-screen pattern (jest.mock endpoints + RNTL), NO MSW.
// Clone of exemplar A (parcel-detail.test.tsx) adapted to the loss report.
// This projection INCLUDES actor identity, so the test asserts actor names appear.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import LossReportScreen from '../../../../app/(app)/loss-report/[code]';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ code: 'TP-TEST01' }),
  useRouter: () => ({ back: jest.fn() }),
}));
jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: { getLossReport: jest.fn() },
}));

const mockedGetLossReport = endpoints.getLossReport as jest.Mock;

beforeEach(() => mockedGetLossReport.mockReset());

const lossReportPayload = {
  parcel: {
    code: 'TP-TEST01',
    sender_name: 'Alice Wanjiku',
    sender_phone: '+254700000001',
    recipient_name: 'Brian Otieno',
    recipient_phone: '+254700000002',
    route: { origin: 'Nairobi', destination: 'Mombasa' },
    created_at: '2026-11-17T07:00:00Z',
  },
  booking: {
    size_class: 'medium',
    charge: 450,
    payment_confirmed_at: '2026-11-17T07:05:00Z',
  },
  timeline: [
    {
      event_type: 'registered',
      actor_id: 1,
      actor_name: 'Alice Wanjiku',
      actor_role: 'sender',
      captured_at: '2026-11-17T08:00:00Z',
      received_at: '2026-11-17T08:00:01Z',
      payload: {},
    },
    {
      event_type: 'in_transit',
      actor_id: 2,
      actor_name: 'Carol Muthoni',
      actor_role: 'driver',
      captured_at: '2026-11-17T09:00:00Z',
      received_at: '2026-11-17T09:00:01Z',
      payload: {},
    },
  ],
  generated_at: '2026-11-17T10:00:00Z',
  source: 'immutable custody log',
};

it('renders the evidence with actor identity and the source line', async () => {
  mockedGetLossReport.mockResolvedValue(lossReportPayload);
  const view = await renderWithProviders(<LossReportScreen />);
  await waitFor(() => expect(view.getByTestId('loss-parcel')).toBeTruthy());
  expect(view.getByTestId('loss-booking')).toBeTruthy();
  expect(view.getByTestId('loss-timeline')).toBeTruthy();
  // Actor identity is rendered in the custody timeline (evidence completeness).
  expect(view.getAllByText(/Alice Wanjiku/).length).toBeGreaterThan(0);
  expect(view.getByText(/Carol Muthoni/)).toBeTruthy();
  // Provenance footer.
  expect(view.getByTestId('loss-source')).toBeTruthy();
  expect(view.getByText(/Source: immutable custody log/)).toBeTruthy();
});

it('shows an error state with retry and refetches on press', async () => {
  mockedGetLossReport.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<LossReportScreen />);
  await waitFor(() => expect(view.getByTestId('loss-retry')).toBeTruthy());
  expect(view.getByText('Could not load the loss report.')).toBeTruthy();
  fireEvent.press(view.getByTestId('loss-retry'));
  await waitFor(() => expect(mockedGetLossReport).toHaveBeenCalledTimes(2));
});
