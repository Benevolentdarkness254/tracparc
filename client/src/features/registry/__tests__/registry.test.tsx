// Packet S14 — registry administration screens (RNTL + jest.mock endpoints,
// NO MSW). Clone of the S08 read-screen test pattern; flash-list is flattened to
// a View because it relies on native layout measurement. Every fireEvent is
// awaited (RNTL v14 + React 19) and queries come from the render result.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import RegistryIndexScreen from '../../../../app/(app)/registry/index';
import RegistryImportScreen from '../../../../app/(app)/registry/import';
import RegistryConflictsScreen from '../../../../app/(app)/registry/conflicts';
import RegistryHistoryScreen from '../../../../app/(app)/registry/history';
import RegistryRoutesScreen from '../../../../app/(app)/registry/routes';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { useAuthStore } from '../../../lib/auth/authStore';
import { useRouter } from 'expo-router';
import type {
  ConfigStateRow,
  ConflictQueueEntry,
  ImportOutcome,
  ImportReportRow,
} from '../../../lib/api/endpoints';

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
  usePathname: () => '/registry',
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getConfigState: jest.fn(),
    getConfigConflicts: jest.fn(),
    getImportReports: jest.fn(),
    getConfigDomain: jest.fn(),
    putConfig: jest.fn(),
    retireConfig: jest.fn(),
    postImport: jest.fn(),
  },
}));

// The screens select identity.role via the zustand hook; emulate that selector.
jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

const mockedGetConfigState = endpoints.getConfigState as jest.Mock;
const mockedGetConfigConflicts = endpoints.getConfigConflicts as jest.Mock;
const mockedGetImportReports = endpoints.getImportReports as jest.Mock;
const mockedGetConfigDomain = endpoints.getConfigDomain as jest.Mock;
const mockedPutConfig = endpoints.putConfig as jest.Mock;
const mockedRetireConfig = endpoints.retireConfig as jest.Mock;
const mockedPostImport = endpoints.postImport as jest.Mock;
const mockUseRouter = useRouter as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockRole: { current: string | null } = { current: 'parcel_ops_manager' };

const stateRow = (domain: string, stale: boolean): ConfigStateRow => ({
  domain,
  mode: 'api',
  last_import_at: '2026-11-17T08:00:00Z',
  stale_after_secs: 86400,
  stale,
});

// The server sends the whole conflicting row, not a label (configsource.Conflict).
const conflict = {
  key: 'Nairobi-Mombasa',
  existing: { name: 'Old route', external_id: 'RTE-001' },
  incoming: { name: 'New route', external_id: 'RTE-009' },
  reason: 'name mismatch',
};

const conflictEntry: ConflictQueueEntry = { domain: 'routes', conflicts: [conflict] };

const outcome: ImportOutcome = {
  domain: 'depots',
  source: 'api',
  outcome: 'conflict',
  result: { new: [], updated: [], conflict: [], unchanged: 0 },
  counts: { new: 1, updated: 2, conflict: 1, unchanged: 3 },
  digest: 'sha256:abc123',
  conflicts: [conflict],
};

const report = (id: number, domain: string, outcomeValue: string, at: string): ImportReportRow => ({
  id,
  sacco_id: 1,
  domain,
  source: 'file',
  file_name: `${domain}.csv`,
  file_sha256: 'abcdef1234567890',
  outcome: outcomeValue,
  counts: { new: 1, conflict: 1 },
  notes: null,
  actor_id: 7,
  created_at: at,
});

beforeEach(() => {
  mockRole.current = 'parcel_ops_manager';
  jest.clearAllMocks();
  mockUseRouter.mockReturnValue({ push: mockPush, back: mockBack });
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: mockRole.current ? { role: mockRole.current } : null }),
  );
  mockedGetConfigState.mockResolvedValue([]);
  mockedGetConfigConflicts.mockResolvedValue([]);
  mockedGetImportReports.mockResolvedValue([]);
  mockedGetConfigDomain.mockResolvedValue([]);
  mockedRetireConfig.mockResolvedValue({ domain: 'routes', retired: 1 });
  mockedPostImport.mockResolvedValue(outcome);
});

it('renders state rows with mode and stale chips for an ops role', async () => {
  mockedGetConfigState.mockResolvedValue([stateRow('routes', true), stateRow('depots', false)]);
  mockedGetConfigConflicts.mockResolvedValue([conflictEntry]);
  const view = await renderWithProviders(<RegistryIndexScreen />);
  await waitFor(() => expect(view.getByTestId('registry-state-row-routes')).toBeTruthy());
  expect(view.getByTestId('registry-state-row-depots')).toBeTruthy();
  expect(view.getByTestId('registry-mode-routes')).toBeTruthy();
  expect(view.getByTestId('registry-stale-routes')).toBeTruthy();
  expect(view.getByTestId('registry-stale-depots')).toBeTruthy();
  expect(view.getByText('Stale')).toBeTruthy();
  expect(view.getByText('Fresh')).toBeTruthy();
  expect(view.getByTestId('registry-import')).toBeTruthy();
  expect(view.getByTestId('registry-conflicts')).toBeTruthy();
  expect(view.getByTestId('registry-history')).toBeTruthy();
  expect(view.getByTestId('registry-routes')).toBeTruthy();
  await fireEvent.press(view.getByTestId('registry-routes'));
  expect(mockPush).toHaveBeenCalledWith('/registry/routes');
  // The review queue count is the label of an Expo UI native Button. Expo's
  // native label isn't an RN <Text> node, so assert its accessible name (set on
  // the Host) rather than querying by text.
  await waitFor(() => expect(view.getByLabelText('Review queue (1)')).toBeTruthy());
});

it('shows registry-forbidden for a sender role', async () => {
  mockRole.current = 'sender';
  const view = await renderWithProviders(<RegistryIndexScreen />);
  expect(view.getByTestId('registry-forbidden')).toBeTruthy();
  expect(
    view.getByText('Registry administration is available to ops managers and tech admins'),
  ).toBeTruthy();
});

it('renders conflict queue entries and rows', async () => {
  mockedGetConfigConflicts.mockResolvedValue([conflictEntry]);
  const view = await renderWithProviders(<RegistryConflictsScreen />);
  await waitFor(() => expect(view.getByTestId('conflicts-entry-routes')).toBeTruthy());
  expect(view.getByTestId('conflict-row-0')).toBeTruthy();
  expect(view.getByText('name mismatch')).toBeTruthy();
  // The row is an object of the source fields; the reviewer sees the
  // identifying ones joined, not "[object Object]".
  expect(view.getByText(/Existing: Old route/)).toBeTruthy();
  expect(view.getByText(/Incoming: New route/)).toBeTruthy();
});

it('shows the conflicts empty state when the queue is clear', async () => {
  mockedGetConfigConflicts.mockResolvedValue([]);
  const view = await renderWithProviders(<RegistryConflictsScreen />);
  await waitFor(() => expect(view.getByTestId('conflicts-empty')).toBeTruthy());
  expect(view.getByText('No unresolved conflicts')).toBeTruthy();
});

it('renders counts and conflicts for a dry-run import', async () => {
  const view = await renderWithProviders(<RegistryImportScreen />);
  expect(view.getByTestId('import-domain-trigger')).toBeTruthy();
  expect(view.getByTestId('import-source-trigger')).toBeTruthy();
  await fireEvent.press(view.getByTestId('import-run'));
  await waitFor(() => expect(view.getByTestId('import-result')).toBeTruthy());
  expect(mockedPostImport).toHaveBeenCalledWith('depots', 'api', true);
  expect(view.getByTestId('import-count-new')).toBeTruthy();
  expect(view.getByTestId('import-count-conflict')).toBeTruthy();
  expect(view.getByTestId('import-conflict-0')).toBeTruthy();
  expect(view.getByTestId('import-digest')).toBeTruthy();
  expect(
    view.getByText('Conflicts are never auto-merged — resolve in the source system'),
  ).toBeTruthy();
});

it('flips the dry-run toggle so a second run applies', async () => {
  const view = await renderWithProviders(<RegistryImportScreen />);
  await fireEvent.press(view.getByTestId('import-dry-toggle'));
  await fireEvent.press(view.getByTestId('import-run'));
  await waitFor(() => expect(mockedPostImport).toHaveBeenCalledWith('depots', 'api', false));
});

it('renders import history rows newest first', async () => {
  mockedGetImportReports.mockResolvedValue([
    report(1, 'routes', 'applied', '2026-11-16T08:00:00Z'),
    report(2, 'depots', 'conflict', '2026-11-17T08:00:00Z'),
  ]);
  const view = await renderWithProviders(<RegistryHistoryScreen />);
  await waitFor(() => expect(view.getByTestId('history-row-2')).toBeTruthy());
  expect(view.getByTestId('history-row-1')).toBeTruthy();
  expect(view.getByTestId('history-outcome-2')).toBeTruthy();
  expect(view.getByTestId('history-outcome-1')).toBeTruthy();
  expect(view.getAllByText('SHA256: abcdef123456').length).toBeGreaterThan(0);
});

it('lets an ops manager edit route stages and save them as JSON', async () => {
  mockedGetConfigDomain.mockResolvedValue([
    { origin: 'Nairobi', destination: 'Kisumu', stages: '["Nakuru", "Kericho"]' },
  ]);
  mockedPutConfig.mockResolvedValue({ domain: 'routes', updated: 1 });

  const view = await renderWithProviders(<RegistryRoutesScreen />);
  await waitFor(() => expect(view.getByTestId('route-stages-0')).toBeTruthy());
  await fireEvent.changeText(view.getByTestId('route-stages-0'), 'Nairobi, Nakuru, Kericho, Kisumu');
  await fireEvent.press(view.getByTestId('routes-save'));

  await waitFor(() => expect(mockedPutConfig).toHaveBeenCalledTimes(1));
  expect(mockedPutConfig).toHaveBeenCalledWith('routes', [
    {
      origin: 'Nairobi',
      destination: 'Kisumu',
      stages: JSON.stringify(['Nairobi', 'Nakuru', 'Kericho', 'Kisumu']),
    },
  ]);
});

it('lets an ops manager add a new route', async () => {
  mockedGetConfigDomain.mockResolvedValue([
    { origin: 'Nairobi', destination: 'Kisumu', stages: '["Nakuru", "Kericho"]' },
  ]);
  mockedPutConfig.mockResolvedValue({ domain: 'routes', updated: 2 });

  const view = await renderWithProviders(<RegistryRoutesScreen />);
  await waitFor(() => expect(view.getByTestId('route-stages-0')).toBeTruthy());
  await fireEvent.press(view.getByTestId('routes-add'));

  await fireEvent.changeText(view.getByTestId('route-origin-1'), 'Nakuru');
  await fireEvent.changeText(view.getByTestId('route-destination-1'), 'Kisumu');
  await fireEvent.changeText(view.getByTestId('route-stages-1'), 'Nakuru, Kericho');
  await fireEvent.press(view.getByTestId('routes-save'));

  await waitFor(() => expect(mockedPutConfig).toHaveBeenCalledTimes(1));
  expect(mockedPutConfig.mock.calls[0][1]).toHaveLength(2);
  expect(mockedPutConfig.mock.calls[0][1][1]).toEqual({
    origin: 'Nakuru',
    destination: 'Kisumu',
    stages: JSON.stringify(['Nakuru', 'Kericho']),
  });
});

it('retires a route without deleting it', async () => {
  mockedGetConfigDomain.mockResolvedValue([
    { origin: 'Nairobi', destination: 'Kisumu', stages: '["Nakuru", "Kericho"]' },
  ]);
  mockedRetireConfig.mockResolvedValue({ domain: 'routes', retired: 1 });

  const view = await renderWithProviders(<RegistryRoutesScreen />);
  await waitFor(() => expect(view.getByTestId('route-retire-0')).toBeTruthy());
  await fireEvent.press(view.getByTestId('route-retire-0'));

  await waitFor(() => expect(mockedRetireConfig).toHaveBeenCalledTimes(1));
  expect(mockedRetireConfig).toHaveBeenCalledWith('routes', [
    { origin: 'Nairobi', destination: 'Kisumu', stages: '["Nakuru", "Kericho"]' },
  ]);
});

it('hides the route editor from roles that cannot manage reference data', async () => {
  mockRole.current = 'sender';
  const view = await renderWithProviders(<RegistryRoutesScreen />);
  expect(view.getByTestId('routes-forbidden')).toBeTruthy();
  expect(mockedGetConfigDomain).not.toHaveBeenCalled();
});
