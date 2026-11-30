// Account surface tests (RNTL + jest.mock endpoints, NO MSW).
//
// The avatar is the way into the account, and the account is where the three
// things a stuck user needs live: who they are, how to report a technical
// problem, and how to sign out. These tests assert the account screen shows
// the person's own details (never another account's), that the report form
// posts what the user typed, and that the app-bar avatar only appears for a
// signed-in session — the sign-in screens share the same AppBar.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import AccountScreen from '../../../../app/(app)/account/index';
import ReportIssueScreen from '../../../../app/(app)/account/report';
import { Screen } from '../../../components';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(() => ({})),
  useRouter: () => ({ back: mockBack, push: mockPush, replace: jest.fn() }),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getMyProfile: jest.fn(),
    postIssueReport: jest.fn(),
  },
}));

jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

const mockedGetMyProfile = endpoints.getMyProfile as jest.Mock;
const mockedPostIssueReport = endpoints.postIssueReport as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockClear = jest.fn();
const mockIdentity: { current: { userId: string; saccoId: string; role: string } | null } = {
  current: { userId: '3', saccoId: '1', role: 'sender' },
};

const profile = {
  user_id: 3,
  name: 'Grace Wanjiru',
  phone: '+254700000004',
  role: 'sender',
  sacco_id: 1,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockIdentity.current = { userId: '3', saccoId: '1', role: 'sender' };
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: mockIdentity.current, clear: mockClear }),
  );
  mockedGetMyProfile.mockResolvedValue(profile);
  mockedPostIssueReport.mockResolvedValue({ id: 42, created_at: '2026-11-30T13:51:04Z' });
});

describe('account screen', () => {
  it('shows the signed-in person’s own details', async () => {
    const { getByTestId } = await renderWithProviders(<AccountScreen />);

    await waitFor(() => expect(getByTestId('account-detail-name')).toBeTruthy());
    // RNTL matches the whole rendered text, so the DataRow label is part of it.
    expect(getByTestId('account-detail-name')).toHaveTextContent(/Grace Wanjiru/);
    expect(getByTestId('account-detail-phone')).toHaveTextContent(/\+254700000004/);
    expect(getByTestId('account-detail-role')).toHaveTextContent(/Sender/);
    expect(getByTestId('account-detail-sacco')).toHaveTextContent(/1/);
    expect(getByTestId('account-avatar')).toBeTruthy();
  });

  it('offers the issue report and the sign-out', async () => {
    const { getByTestId } = await renderWithProviders(<AccountScreen />);

    await fireEvent.press(getByTestId('account-report'));
    expect(mockPush).toHaveBeenCalledWith('/account/report');

    await fireEvent.press(getByTestId('account-signout'));
    expect(mockClear).toHaveBeenCalled();
  });
});

describe('issue report', () => {
  it('posts what the user typed and shows the reference', async () => {
    const { getByTestId } = await renderWithProviders(<ReportIssueScreen />);

    await fireEvent.changeText(getByTestId('report-subject-input'), 'Outbox will not sync');
    await fireEvent.changeText(getByTestId('report-details-input'), 'Three events stay pending.');
    await fireEvent.press(getByTestId('report-submit'));

    await waitFor(() => expect(mockedPostIssueReport).toHaveBeenCalled());
    expect(mockedPostIssueReport).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'bug',
        subject: 'Outbox will not sync',
        details: 'Three events stay pending.',
      }),
    );
    await waitFor(() => expect(getByTestId('report-sent')).toBeTruthy());
    expect(getByTestId('report-sent-id')).toHaveTextContent(/42/);
  });

  it('refuses an empty report instead of calling the server', async () => {
    const { getByTestId } = await renderWithProviders(<ReportIssueScreen />);

    await fireEvent.press(getByTestId('report-submit'));

    await waitFor(() => expect(getByTestId('report-error')).toBeTruthy());
    expect(mockedPostIssueReport).not.toHaveBeenCalled();
  });
});

describe('app bar avatar', () => {
  it('sits on every signed-in screen', async () => {
    const { getByTestId } = await renderWithProviders(
      <Screen title="Home">
        <></>
      </Screen>,
    );
    await waitFor(() => expect(getByTestId('appbar-avatar')).toBeTruthy());
  });

  it('stays away while signed out', async () => {
    mockIdentity.current = null;
    const { queryByTestId } = await renderWithProviders(
      <Screen title="Sign in">
        <></>
      </Screen>,
    );
    await waitFor(() => expect(queryByTestId('appbar-avatar')).toBeNull());
  });
});
