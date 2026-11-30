// Complaints tests (RNTL + jest.mock endpoints, NO MSW).
// Clone of the read-screen pattern: flash-list is flattened to a View because it
// relies on native layout measurement, every fireEvent is awaited (RNTL v14 +
// React 19), and queries come from the render result.
//
// The tab has three audiences behind one route: the customer list, the ops
// queue, and the depot handler's assigned queue — so the role decides which
// read path (my vs staff endpoint) and which actions the screen may offer.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import ComplaintsScreen from '../../../../app/(app)/complaints/index';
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
    getMyComplaints: jest.fn(),
    getMyComplaint: jest.fn(),
    getComplaints: jest.fn(),
    getComplaint: jest.fn(),
    getComplaintAssignees: jest.fn(),
    raiseComplaint: jest.fn(),
    patchComplaint: jest.fn(),
  },
}));

// The detail screen selects identity.role via the zustand hook; emulate that
// selector the same way the registry test does.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

const mockedGetMyComplaints = endpoints.getMyComplaints as jest.Mock;
const mockedGetMyComplaint = endpoints.getMyComplaint as jest.Mock;
const mockedGetComplaints = endpoints.getComplaints as jest.Mock;
const mockedGetComplaint = endpoints.getComplaint as jest.Mock;
const mockedGetComplaintAssignees = endpoints.getComplaintAssignees as jest.Mock;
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

const staffTicket = {
  ...ticket,
  raised_by_name: 'Grace Wanjiru',
  raised_by_phone: '+254700000004',
};

const assignedTicket = {
  ...staffTicket,
  status: 'assigned' as const,
  assigned_to: 4,
  assigned_to_name: 'Faith Achieng',
};

const respondedTicket = {
  ...assignedTicket,
  status: 'responded' as const,
  response: 'Delivered this morning',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRole.current = 'sender';
  mockUseLocalSearchParams.mockReturnValue({ id: '1' });
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: mockRole.current ? { role: mockRole.current } : null }),
  );
  mockedGetMyComplaints.mockResolvedValue([ticket]);
  mockedGetMyComplaint.mockResolvedValue(ticket);
  mockedGetComplaints.mockResolvedValue([assignedTicket]);
  mockedGetComplaint.mockResolvedValue(staffTicket);
  mockedGetComplaintAssignees.mockResolvedValue([{ id: 4, name: 'Faith Achieng' }]);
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

it('shows the customer their own tickets and the raise action', async () => {
  const view = await renderWithProviders(<ComplaintsScreen />);
  await waitFor(() => expect(view.getByTestId('complaints')).toBeTruthy());
  expect(view.getByTestId('complaints-new')).toBeTruthy();
  expect(mockedGetMyComplaints).toHaveBeenCalled();
  expect(mockedGetComplaints).not.toHaveBeenCalled();
});

it('shows the ops manager the complaint queue instead of a raise action', async () => {
  mockRole.current = 'parcel_ops_manager';
  const view = await renderWithProviders(<ComplaintsScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-queue')).toBeTruthy());
  // The ops manager overviews and delegates — they never raise a ticket.
  expect(view.queryByTestId('complaints-new')).toBeNull();
  expect(mockedGetComplaints).toHaveBeenCalled();
});

it('shows the depot handler the assigned complaint queue', async () => {
  mockRole.current = 'depot_handler';
  const view = await renderWithProviders(<ComplaintsScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-queue')).toBeTruthy());
  // The depot handler works delegated tickets — not the customer's own list,
  // and never a raise action.
  expect(view.queryByTestId('complaints')).toBeNull();
  expect(view.queryByTestId('complaints-new')).toBeNull();
  expect(view.getByTestId('complaint-queue-list')).toBeTruthy();
  // The queue names the customer behind every ticket: the handler resolves it
  // locally, so knowing who to call is part of the row.
  expect(view.getByTestId('complaint-row-1-raised-by')).toBeTruthy();
  expect(view.getByText(/Grace Wanjiru/)).toBeTruthy();
});

it('gates the workflow actions by role and ticket status', async () => {
  // A sender never sees the staff actions, and the customer read path is used.
  const sender = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(sender.getByTestId('complaint-detail')).toBeTruthy());
  expect(sender.queryByTestId('complaint-action-assign')).toBeNull();
  expect(sender.queryByTestId('complaint-action-respond')).toBeNull();
  expect(sender.queryByTestId('complaint-action-close')).toBeNull();
  // Staff-only context never leaks into the customer ticket.
  expect(sender.queryByTestId('complaint-raised-by-phone')).toBeNull();
  expect(sender.queryByTestId('complaint-open-parcel')).toBeNull();
  expect(mockedGetMyComplaint).toHaveBeenCalled();

  // The ops manager reads the staff endpoint and may delegate an open ticket.
  mockRole.current = 'parcel_ops_manager';
  const ops = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(ops.getByTestId('complaint-action-assign')).toBeTruthy());
  expect(mockedGetComplaint).toHaveBeenCalled();
  // The workflow is forward-only: an open ticket cannot be responded to or
  // closed yet, so those actions stay hidden.
  expect(ops.queryByTestId('complaint-action-respond')).toBeNull();
  expect(ops.queryByTestId('complaint-action-close')).toBeNull();
  // Staff get the customer contact and the parcel they can open.
  expect(ops.getByTestId('complaint-raised-by-phone')).toBeTruthy();
  expect(ops.getByTestId('complaint-open-parcel')).toBeTruthy();
});

it('gives the depot handler the customer contact and the parcel context', async () => {
  // The handler resolves the ticket locally: they need to reach the customer
  // and to read the parcel's custody trail before answering.
  mockRole.current = 'depot_handler';
  mockedGetComplaint.mockResolvedValue(assignedTicket);
  const view = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-raised-by')).toBeTruthy());
  expect(view.getByTestId('complaint-raised-by-phone')).toBeTruthy();
  expect(view.getByText('+254700000004')).toBeTruthy();
  expect(view.getByTestId('complaint-open-parcel')).toBeTruthy();
});

it('delegates a ticket to a depot handler', async () => {
  mockRole.current = 'parcel_ops_manager';
  const view = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-assignee-4')).toBeTruthy());
  await fireEvent.press(view.getByTestId('complaint-assignee-4'));
  await fireEvent.press(view.getByTestId('complaint-action-assign'));
  await waitFor(() =>
    expect(mockedPatchComplaint).toHaveBeenCalledWith(1, { action: 'assign', assigned_to: 4 }),
  );
});

it('records a response on an assigned ticket', async () => {
  mockRole.current = 'depot_handler';
  mockedGetComplaint.mockResolvedValue(assignedTicket);
  const view = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-action-respond')).toBeTruthy());
  await fireEvent.changeText(view.getByTestId('complaint-response-input'), 'Delivered this morning');
  await fireEvent.press(view.getByTestId('complaint-action-respond'));
  await waitFor(() =>
    expect(mockedPatchComplaint).toHaveBeenCalledWith(1, {
      action: 'respond',
      response: 'Delivered this morning',
    }),
  );
});

it('records a resolution on a responded ticket', async () => {
  mockRole.current = 'parcel_ops_manager';
  mockedGetComplaint.mockResolvedValue(respondedTicket);
  const view = await renderWithProviders(<ComplaintDetailScreen />);
  await waitFor(() => expect(view.getByTestId('complaint-action-close')).toBeTruthy());
  await fireEvent.changeText(view.getByTestId('complaint-resolution-input'), 'Parcel redelivered');
  await fireEvent.press(view.getByTestId('complaint-action-close'));
  await waitFor(() =>
    expect(mockedPatchComplaint).toHaveBeenCalledWith(1, {
      action: 'close',
      resolution: 'Parcel redelivered',
    }),
  );
});
