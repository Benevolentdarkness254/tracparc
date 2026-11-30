// The technical issue queue and the administrator's home dashboard
// (RNTL + jest.mock endpoints, NO MSW).
//
// An issue report is the one surface where a user tells the technical team
// that something is broken, so the queue has to answer three questions for
// an administrator: who reported it, what they said, and which category it
// belongs to — and it must stay shut to everyone else.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import AdminIssuesScreen from '../../../../app/(app)/admin/issues';
import HomeScreen from '../../../../app/(app)/index';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';
import { useConfigState, useConflicts } from '../../../features/registry/useRegistry';
import type { IssueReportRow } from '../../../lib/api/endpoints';

jest.mock('expo-router', () => ({
  useRouter: jest.fn(),
  usePathname: () => '/',
  useLocalSearchParams: () => ({}),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getIssueReports: jest.fn(),
    getMyProfile: jest.fn(),
    postIssueReport: jest.fn(),
  },
}));

// The screens select identity.role via the zustand hook; emulate that selector.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

// The home screen reads the sync store for the "last synced" line; the real
// store opens SQLite, which has no place in a unit test.
jest.mock('../../../lib/sync/syncService', () => ({
  useSyncStore: jest.fn((selector: (s: unknown) => unknown) => selector({ lastSyncedAt: null })),
}));

// The dashboard reads the registry state through the shared registry hooks.
jest.mock('../../../features/registry/useRegistry', () => ({
  useConfigState: jest.fn(),
  useConflicts: jest.fn(),
}));

const mockedGetIssueReports = endpoints.getIssueReports as jest.Mock;
const mockedGetMyProfile = endpoints.getMyProfile as jest.Mock;
const mockUseRouter = useRouter as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;
const mockUseConfigState = useConfigState as unknown as jest.Mock;
const mockUseConflicts = useConflicts as unknown as jest.Mock;

const mockPush = jest.fn();
const mockClear = jest.fn();
const mockRole: { current: string | null } = { current: 'tech_admin' };

const reports: IssueReportRow[] = [
  {
    id: 1,
    category: 'network',
    subject: 'Sync never finishes at the depot',
    details: 'Three events stay pending since this morning.',
    app_version: '1.0.0',
    device: 'android 14',
    created_at: '2026-11-30T13:57:14Z',
    user_id: 3,
    reporter_name: 'Grace Wanjiru',
  },
  {
    id: 2,
    category: 'bug',
    subject: 'Parcel list shows the wrong code',
    details: 'Tapping a parcel opens another one.',
    created_at: '2026-11-29T09:12:00Z',
    user_id: 4,
    reporter_name: 'Peter Otieno',
  },
];

const configRows = [
  { domain: 'routes', mode: 'api', last_import_at: '2026-11-27T08:00:00Z', stale_after_secs: 86400, stale: false },
  { domain: 'depots', mode: 'file', last_import_at: '2026-11-28T06:30:00Z', stale_after_secs: 86400, stale: false },
  { domain: 'vehicles', mode: 'api', last_import_at: null, stale_after_secs: 86400, stale: true },
];

beforeEach(() => {
  mockRole.current = 'tech_admin';
  jest.clearAllMocks();
  mockUseRouter.mockReturnValue({ push: mockPush, back: jest.fn() });
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({
      identity: mockRole.current
        ? { userId: '3', saccoId: '1', role: mockRole.current }
        : null,
      clear: mockClear,
    }),
  );
  mockedGetIssueReports.mockResolvedValue(reports);
  mockedGetMyProfile.mockResolvedValue({
    user_id: 3,
    name: 'Grace Wanjiru',
    phone: '+254700000004',
    role: 'tech_admin',
    sacco_id: 1,
  });
  mockUseConfigState.mockReturnValue({
    data: configRows,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  // The endpoint groups the queue by domain, so the tile counts the
  // individual conflicts inside those groups — not the number of domains.
  mockUseConflicts.mockReturnValue({
    data: [
      {
        domain: 'crew',
        conflicts: [
          {
            key: 'phone:+254700000002',
            existing: { id: '2', name: 'Joseph Kimani', phone: '+254700000002' },
            incoming: { id: '', name: 'Joseph K. (duplicate record)', phone: '+254700000002' },
            reason: 'same natural key, different external_id — needs human decision',
          },
        ],
      },
    ],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
});

describe('technical issue queue', () => {
  it('shows the reports to an administrator', async () => {
    const { getByTestId } = await renderWithProviders(<AdminIssuesScreen />);

    await waitFor(() => expect(getByTestId('admin-issue-row-1')).toBeTruthy());
    expect(getByTestId('admin-issue-subject-1')).toHaveTextContent(/Sync never finishes at the depot/);
    expect(getByTestId('admin-issue-reporter-1')).toHaveTextContent(/Grace Wanjiru/);
    expect(getByTestId('admin-issue-category-1')).toHaveTextContent(/Network/);
    expect(getByTestId('admin-issue-row-2')).toBeTruthy();
  });

  it('keeps the queue away from a customer', async () => {
    mockRole.current = 'sender';
    const { getByTestId, queryByTestId } = await renderWithProviders(<AdminIssuesScreen />);

    expect(getByTestId('admin-issues-forbidden')).toBeTruthy();
    expect(queryByTestId('admin-issues-list')).toBeNull();
    expect(mockedGetIssueReports).not.toHaveBeenCalled();
  });

  it('narrows the list with the filter chips', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(<AdminIssuesScreen />);
    await waitFor(() => expect(getByTestId('admin-issue-row-1')).toBeTruthy());

    await fireEvent.press(getByTestId('admin-issue-filter-bug'));

    await waitFor(() => expect(queryByTestId('admin-issue-row-1')).toBeNull());
    expect(getByTestId('admin-issue-row-2')).toBeTruthy();
  });

  it('shows the filter empty state when a category has no reports', async () => {
    const { getByTestId } = await renderWithProviders(<AdminIssuesScreen />);
    await waitFor(() => expect(getByTestId('admin-issue-row-1')).toBeTruthy());

    await fireEvent.press(getByTestId('admin-issue-filter-data'));

    await waitFor(() => expect(getByTestId('admin-issues-filter-empty')).toBeTruthy());
    expect(getByTestId('admin-issues-filter-empty')).toHaveTextContent(/No data reports/);
  });

  it('expands a row to show the details and collapses it again', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(<AdminIssuesScreen />);
    await waitFor(() => expect(getByTestId('admin-issue-row-1')).toBeTruthy());

    expect(queryByTestId('admin-issue-details-1')).toBeNull();

    await fireEvent.press(getByTestId('admin-issue-row-1'));

    await waitFor(() => expect(getByTestId('admin-issue-details-1')).toBeTruthy());
    expect(getByTestId('admin-issue-details-1')).toHaveTextContent(/Three events stay pending/);
    expect(getByTestId('admin-issue-meta-1')).toHaveTextContent(/App 1\.0\.0/);
    expect(getByTestId('admin-issue-meta-1')).toHaveTextContent(/Device android 14/);

    await fireEvent.press(getByTestId('admin-issue-row-1'));

    await waitFor(() => expect(queryByTestId('admin-issue-details-1')).toBeNull());
  });

  it('keeps one row expanded at a time', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(<AdminIssuesScreen />);
    await waitFor(() => expect(getByTestId('admin-issue-row-1')).toBeTruthy());

    await fireEvent.press(getByTestId('admin-issue-row-1'));
    await waitFor(() => expect(getByTestId('admin-issue-details-1')).toBeTruthy());

    await fireEvent.press(getByTestId('admin-issue-row-2'));

    await waitFor(() => expect(getByTestId('admin-issue-details-2')).toBeTruthy());
    expect(queryByTestId('admin-issue-details-1')).toBeNull();
  });

  it('shows the empty queue when nothing has been filed', async () => {
    mockedGetIssueReports.mockResolvedValue([]);
    const { getByTestId } = await renderWithProviders(<AdminIssuesScreen />);

    await waitFor(() => expect(getByTestId('admin-issues-empty')).toBeTruthy());
    expect(getByTestId('admin-issues-empty')).toHaveTextContent(
      /No issue reports yet — the technical team sees them here as soon as they are filed/,
    );
  });
});

describe('administrator home', () => {
  it('renders the administration tiles and opens the issue queue', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<HomeScreen />);

    await waitFor(() => expect(getByTestId('admin-tile-issues')).toBeTruthy());
    expect(getByText('Administration')).toBeTruthy();
    expect(getByTestId('admin-tile-issues-value')).toHaveTextContent(/2/);
    expect(getByTestId('admin-tile-conflicts')).toBeTruthy();
    expect(getByTestId('admin-tile-conflicts-value')).toHaveTextContent(/1/);
    expect(getByTestId('admin-tile-domains')).toBeTruthy();
    expect(getByTestId('admin-tile-domains-value')).toHaveTextContent(/3/);
    expect(getByTestId('admin-tile-import')).toBeTruthy();

    await fireEvent.press(getByTestId('admin-tile-issues'));

    expect(mockPush).toHaveBeenCalledWith('/admin/issues');
  });

  it('hides the administration section from a customer', async () => {
    mockRole.current = 'sender';
    const { queryByTestId } = await renderWithProviders(<HomeScreen />);

    expect(queryByTestId('admin-tile-issues')).toBeNull();
  });
});
