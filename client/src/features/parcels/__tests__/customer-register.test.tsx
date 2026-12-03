// Customer registration is not the depot counter form: the sender is the
// signed-in customer, the SACCO is chosen from their memberships/public
// directory, and the SACCO prices the parcel at the counter. The staff-only
// sender, size, charge and payment fields must not appear.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import RegisterParcelScreen from '../../../../app/(app)/parcels/register';
import { renderWithProviders } from '../../../test/render';
import { endpoints } from '../../../lib/api/endpoints';
import { getMyMemberships } from '../../../lib/api/auth';
import { listPublicSaccos } from '../../../lib/api/onboarding';
import { useAuthStore } from '../../../lib/auth/authStore';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: mockReplace }),
}));

jest.mock('../../../lib/api/endpoints', () => ({
  endpoints: {
    getRoutes: jest.fn(),
    registerParcel: jest.fn(),
    getMyProfile: jest.fn(),
  },
}));

jest.mock('../../../lib/api/auth', () => ({
  getMyMemberships: jest.fn(),
}));

jest.mock('../../../lib/api/onboarding', () => ({
  listPublicSaccos: jest.fn(),
}));

jest.mock('../../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

jest.mock('../../../lib/custody/capture', () => ({
  rememberParcel: jest.fn(),
  captureCustody: jest.fn(),
}));

jest.mock('../../../lib/sync/syncService', () => ({
  useSyncStore: jest.fn((selector: (s: unknown) => unknown) => selector({ run: jest.fn() })),
}));

const mockedGetRoutes = endpoints.getRoutes as jest.Mock;
const mockedRegister = endpoints.registerParcel as jest.Mock;
const mockedGetMyProfile = endpoints.getMyProfile as jest.Mock;
const mockedGetMyMemberships = getMyMemberships as jest.Mock;
const mockedListPublicSaccos = listPublicSaccos as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

// Expo UI's native adapter exposes onButtonPress and react-native-paper's
// web Menu.Item exposes onClick; RNTL's fireEvent.press does not reach
// either. Fall back to fireEvent for ordinary RN controls.
async function pressControl(view: { getByTestId: (id: string) => any }, testID: string) {
  const element = view.getByTestId(testID);
  if (typeof element?.props?.onButtonPress === 'function') {
    await element.props.onButtonPress();
  } else if (typeof element?.props?.onClick === 'function') {
    await element.props.onClick();
  } else {
    await fireEvent.press(element);
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: { userId: '3', role: 'customer', scope: 'network', saccoId: '0' } }),
  );
  mockedGetMyProfile.mockResolvedValue({
    user_id: 3,
    name: 'Grace Wanjiru',
    phone: '+254700000004',
    role: 'customer',
    scope: 'network',
    sacco_id: 0,
  });
  mockedGetMyMemberships.mockResolvedValue({
    memberships: [
      {
        sacco_id: 1,
        sacco_name: 'Test Umoja Shuttle',
        role: 'customer',
        source: 'self_join',
        status: 'active',
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    platform: false,
    current: { scope: 'network', role: 'customer' },
  });
  mockedListPublicSaccos.mockResolvedValue([]);
  mockedGetRoutes.mockResolvedValue([
    { id: '1', origin: 'Nairobi', destination: 'Kisumu' },
  ]);
  mockedRegister.mockResolvedValue({ id: 5, code: 'TP-CUST01' });
});

it('shows the sender identity, not the depot pricing/payment fields', async () => {
  const view = await renderWithProviders(<RegisterParcelScreen />);

  await waitFor(() => expect(view.getByTestId('register-sender-card')).toBeTruthy());
  expect(view.getByTestId('register-sender-name')).toHaveTextContent('Grace Wanjiru');
  expect(view.getByTestId('register-sender-phone')).toHaveTextContent('+254700000004');
  expect(view.getByTestId('register-customer-note')).toBeTruthy();
  expect(view.queryByTestId('register-size-class')).toBeNull();
  expect(view.queryByTestId('register-charge')).toBeNull();
  expect(view.queryByTestId('register-payment-confirmed')).toBeNull();
  await waitFor(() => expect(view.getByTestId('register-destination-trigger')).toBeTruthy());
});

it('registers the parcel for the signed-in sender and chosen SACCO', async () => {
  const view = await renderWithProviders(<RegisterParcelScreen />);
  await waitFor(() => expect(view.getByTestId('register-destination-trigger')).toBeTruthy());

  await pressControl(view, 'register-destination-trigger');
  await waitFor(() => expect(view.getByTestId('register-destination-option-1')).toBeTruthy());
  await pressControl(view, 'register-destination-option-1');
  await waitFor(() =>
    expect(view.getByTestId('register-destination-trigger')).toHaveTextContent(/Kisumu/),
  );

  fireEvent.changeText(view.getByTestId('register-recipient-name-input'), 'John Mwangi');
  fireEvent.changeText(view.getByTestId('register-recipient-phone-input'), '+254711100001');
  await waitFor(() =>
    expect(view.getByTestId('register-recipient-name-input').props.value).toBe('John Mwangi'),
  );
  await waitFor(() =>
    expect(view.getByTestId('register-recipient-phone-input').props.value).toBe('+254711100001'),
  );
  await pressControl(view, 'register-submit');

  await waitFor(() => expect(mockedRegister).toHaveBeenCalled());
  expect(mockedRegister.mock.calls[0][0]).toEqual(
    expect.objectContaining({
      route_id: 1,
      sacco_id: 1,
      sender_name: 'Grace Wanjiru',
      sender_phone: '+254700000004',
      recipient_name: 'John Mwangi',
      recipient_phone: '+254711100001',
    }),
  );
});