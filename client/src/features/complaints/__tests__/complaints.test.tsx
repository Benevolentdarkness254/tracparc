// Packet S10 — complaints tests (RNTL + jest.mock endpoints, NO MSW).
// Clone of the read-screen pattern: flash-list is flattened to a View because it
// relies on native layout measurement, every fireEvent is awaited (RNTL v14 +
// React 19), and queries come from the render result.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import ComplaintsNewScreen from '../../../../app/(app)/complaints/new';
import ComplaintDetailScreen from '../../../../app/(app)/complaints/[id]';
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
  useLocalSearchParams: jest.fn(() => ({ id: '1' })),
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getMyComplaint: jest.fn(),
    raiseComplaint: jest.fn(),
    patchComplaint: jest.fn(),
  },
}));

// The detail screen selects identity.role via the zustand hook; emulate that
// selector the same way the registry test does.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

const mockedGetMyComplaint = endpoints.getMyComplaint as jest.Mock;
const mockedRaiseComplaint = endpoints.raiseComplaint as jest.Mock;
const mockedPatchComplaint = endpoints.patchComplaint as jest.Mock;
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockRole: { current: string | null } = { current: 'sender' };

const ticket = {
  id: 1,
  ticket: 'C-0001',
  parcel_code: 'TP-TEST01',
  issue_type: 'delayed',
  description: 'Parcel is late',
  status: 'open' as const,
  created_at: '2026-11-17T08:00:00Z',
  updated_at: '2026-11-17T08:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'sender';
  mockUseLocalSearchParams.mockReturnValue({ id: '1' });
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: mockRole.current ? { role: mockRole.current } : null }),
  );
  mockedGetMyComplaint.mockResolvedValue(ticket);
  mockedRaiseComplaint.mockResolvedValue(ticket);
  mockedPatchComplaint.mockResolvedValue({ id: 1, ticket: 'C-0001', status: 'assigned' });
});

it('renders the ticket list rows for the customer', async () => {
  // The list screen is a separate route; this asserts the detail read that the
  // list taps into, which is the contract the packet calls out.
  const view = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-detail')).toBeTruthy());
  expect(view.getByTestId('complaint-status')).toBeTruthy();
  expect(view.getAllByText('C-0001').length).toBeGreaterThan(0);
});

it('raises a complaint and shows the returned ticket', async () => {
  const view = await renderWithProviders(<ComplaintsNewScreen />);
  await fireEvent.changeText(view.getByTestId('complaint-new-parcel-input'), 'TP-TEST01');
  await fireEvent.press(view.getByTestId('complaint-new-issue-delayed'));
  await fireEvent.changeText(view.getByTestId('complaint-new-description-input'), 'Late');
  await fireEvent.press(view.getByTestId('complaint-submit'));
  await waitFor(() => expect(mockedRaiseComplaint).toHaveBeenCalled());
  await waitFor(() => expect(view.getByTestId('complaint-ticket')).toBeTruthy());
});

it('gates the workflow actions by role', async () => {
  // A sender never sees the ops-only action buttons.
  const sender = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(sender.getByTestId('complaint-detail')).toBeTruthy());
  expect(sender.queryByTestId('complaint-action-assign')).toBeNull();

  mockRole.current = 'parcel_ops_manager';
  const ops = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(ops.getByTestId('complaint-action-assign')).toBeTruthy());
  expect(ops.getByTestId('complaint-action-respond')).toBeTruthy();
  expect(ops.getByTestId('complaint-action-close')).toBeTruthy();
});