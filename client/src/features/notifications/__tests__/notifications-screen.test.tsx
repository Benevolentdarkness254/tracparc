// Packet S08 test — read-screen pattern (jest.mock endpoints + RNTL), NO MSW.
// Clone of exemplar A / S07 adapted to the notifications inbox.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import NotificationsScreen from '../../../../app/(app)/notifications';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useRouter } from 'expo-router';
import type { AppNotification } from '../../../lib/api/endpoints';

// FlashList relies on native layout measurement; render rows directly under RNTL.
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
  useRouter: jest.fn(),
  usePathname: () => '/notifications',
}));
jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: { getNotifications: jest.fn() },
}));

const mockedGetNotifications = endpoints.getNotifications as jest.Mock;
const mockPush = jest.fn();
const mockUseRouter = useRouter as jest.Mock;

const notification = (id: number, code = 'TP-TEST01'): AppNotification => ({
  id,
  parcel_code: code,
  channel: 'sms',
  delivery_status: 'sent',
  parcel_status: 'in_transit',
  last_event: 'in_transit',
  message: `Parcel ${code} is in transit`,
  created_at: '2026-11-17T08:00:00Z',
  last_attempt_at: '2026-11-17T08:00:05Z',
});

beforeEach(() => {
  mockedGetNotifications.mockReset();
  mockPush.mockReset();
  mockUseRouter.mockReturnValue({ push: mockPush });
});

it('renders the inbox with message, parcel code, status chip and delivery detail', async () => {
  mockedGetNotifications.mockResolvedValue([notification(2), notification(1, 'TP-TEST02')]);
  const view = await renderWithProviders(<NotificationsScreen />);
  await waitFor(() => expect(view.getByTestId('inbox-list')).toBeTruthy());
  expect(view.getByTestId('inbox-row-2')).toBeTruthy();
  expect(view.getByTestId('inbox-row-1')).toBeTruthy();
  expect(view.getByText('Parcel TP-TEST01 is in transit')).toBeTruthy();
  expect(view.getByText('TP-TEST02')).toBeTruthy();
  expect(view.getByTestId('inbox-row-2-status')).toBeTruthy();
  expect(view.getByTestId('inbox-row-2-time')).toBeTruthy();
  expect(view.getByTestId('inbox-row-2-delivery')).toBeTruthy();
});

it('opens the parcel detail when a row is pressed', async () => {
  mockedGetNotifications.mockResolvedValue([notification(5, 'TP-OPEN01')]);
  const view = await renderWithProviders(<NotificationsScreen />);
  await waitFor(() => expect(view.getByTestId('inbox-row-5')).toBeTruthy());
  fireEvent.press(view.getByTestId('inbox-row-5'));
  expect(mockPush).toHaveBeenCalledWith('/parcels/TP-OPEN01');
});

it('shows an empty state when there are no notifications', async () => {
  mockedGetNotifications.mockResolvedValue([]);
  const view = await renderWithProviders(<NotificationsScreen />);
  await waitFor(() => expect(view.getByTestId('inbox-empty')).toBeTruthy());
  expect(view.getByText('No notifications yet')).toBeTruthy();
});

it('shows an error state with a labelled retry button when the request fails', async () => {
  mockedGetNotifications.mockRejectedValue(new Error('boom'));
  const view = await renderWithProviders(<NotificationsScreen />);
  await waitFor(() => expect(view.getByTestId('inbox-retry')).toBeTruthy());
  expect(view.getByText('Could not load notifications.')).toBeTruthy();
  expect(view.getByLabelText('Try again')).toBeTruthy();
  fireEvent.press(view.getByTestId('inbox-retry'));
  await waitFor(() => expect(mockedGetNotifications).toHaveBeenCalledTimes(2));
});

it('loads older notifications using the smallest id of the current page as before', async () => {
  mockedGetNotifications
    .mockResolvedValueOnce([notification(20), notification(15)])
    .mockResolvedValueOnce([notification(10)]);
  const view = await renderWithProviders(<NotificationsScreen />);
  await waitFor(() => expect(view.getByTestId('inbox-load-older')).toBeTruthy());
  fireEvent.press(view.getByTestId('inbox-load-older'));
  await waitFor(() => expect(mockedGetNotifications).toHaveBeenCalledTimes(2));
  expect(mockedGetNotifications).toHaveBeenLastCalledWith(
    expect.objectContaining({ before: 15 }),
  );
  await waitFor(() => expect(view.getByTestId('inbox-row-10')).toBeTruthy());
});
