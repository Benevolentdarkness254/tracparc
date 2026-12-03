// Shared harness for the onboarding screen tests: API + router mocked, one
// screen per file (RNTL has a single global root).
import { fireEvent } from '@testing-library/react-native';
import * as onboardingApi from '../../lib/api/onboarding';
import * as authApi from '../../lib/api/auth';
import { useAuthStore } from '../../lib/auth/authStore';

export const mockPush = jest.fn();
export const mockReplace = jest.fn();
export const mockBack = jest.fn();
export const mockRouteParams: { current: Record<string, string> } = { current: {} };

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockRouteParams.current,
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
}));

jest.mock('../../lib/api/onboarding', () => ({
  listPublicSaccos: jest.fn(),
  getPublicSacco: jest.fn(),
  signupCustomer: jest.fn(),
  joinSacco: jest.fn(),
  listStaffInvitations: jest.fn(),
  createStaffInvitation: jest.fn(),
  revokeStaffInvitation: jest.fn(),
  retireStaff: jest.fn(),
  getSaccoProfile: jest.fn(),
  putSaccoProfile: jest.fn(),
  getOnboardingLink: jest.fn(),
  requestInvitationOtp: jest.fn(),
  acceptInvitation: jest.fn(),
}));

jest.mock('../../lib/api/auth', () => ({
  requestOtp: jest.fn(),
  getPlatformSaccos: jest.fn(),
  getMyCredentials: jest.fn(),
}));

jest.mock('../../lib/auth/authStore', () => ({ useAuthStore: jest.fn() }));

// Every Screen renders AccountAvatar, which reads /v1/my/profile.
jest.mock('../../lib/api/endpoints', () => ({
  endpoints: {
    getMyProfile: jest.fn().mockResolvedValue({
      user_id: 3,
      name: 'Grace Wanjiru',
      phone: '+254700000004',
      role: 'customer',
      scope: 'network',
      sacco_id: 0,
    }),
  },
}));

export const mockList = onboardingApi.listPublicSaccos as jest.Mock;
export const mockPublicSacco = onboardingApi.getPublicSacco as jest.Mock;
export const mockSignup = onboardingApi.signupCustomer as jest.Mock;
export const mockJoin = onboardingApi.joinSacco as jest.Mock;
export const mockRequestOtp = authApi.requestOtp as jest.Mock;
export const mockListInvitations = onboardingApi.listStaffInvitations as jest.Mock;
export const mockCreateInvitation = onboardingApi.createStaffInvitation as jest.Mock;
export const mockProfile = onboardingApi.getSaccoProfile as jest.Mock;
export const mockLink = onboardingApi.getOnboardingLink as jest.Mock;
export const mockInvitationOtp = onboardingApi.requestInvitationOtp as jest.Mock;
export const mockAccept = onboardingApi.acceptInvitation as jest.Mock;
export const mockPlatformSaccos = authApi.getPlatformSaccos as jest.Mock;
export const mockGetMyCredentials = authApi.getMyCredentials as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

export const identity: {
  current: null | { userId: string; saccoId: string; role: string; scope: string };
} = { current: null };

export function signedIn(scope: string, role = 'customer') {
  identity.current = { userId: '3', saccoId: scope === 'tenant' ? '1' : '0', role, scope };
}

// A visitor has no session at all: the directory must send them to signup.
export function visitor() {
  identity.current = null;
}

// A press whose handler awaits must run inside an async act scope, else its
// continuation lands after the test and poisons the next render.
export async function press(view: { getByTestId: (id: string) => any }, testID: string) {
  const element = view.getByTestId(testID);
  // @expo/ui uses onButtonPress; react-native elements use onPress.
  if (typeof element?.props?.onButtonPress === 'function') {
    await element.props.onButtonPress();
  } else if (typeof element?.props?.onClick === 'function') {
    await element.props.onClick();
  } else {
    await fireEvent.press(element);
  }
}

// Restores the happy-path implementations; each test calls it in beforeEach.
export function resetOnboardingMocks() {
  jest.clearAllMocks();
  mockRouteParams.current = {};
  signedIn('network');
  mockUseAuthStore.mockImplementation((selector: (s: unknown) => unknown) =>
    selector({ identity: identity.current, clear: jest.fn() }),
  );
  mockList.mockResolvedValue([
    {
      id: 1,
      name: 'Test Umoja Shuttle',
      slug: 'test-umoja-shuttle',
      tagline: 'Nairobi to Kisumu',
      contact_phone: '+254700000001',
      public_signup: true,
    },
    {
      id: 2,
      name: 'Closed SACCO',
      slug: 'closed-sacco',
      tagline: '',
      contact_phone: '',
      public_signup: false,
    },
  ]);
  // The signup screen names its SACCO, so the profile door is mocked too.
  mockPublicSacco.mockResolvedValue({
    id: 1,
    name: 'Test Umoja Shuttle',
    slug: 'test-umoja-shuttle',
    tagline: 'Nairobi to Kisumu',
    contact_phone: '+254700000001',
    public_signup: true,
  });
  mockRequestOtp.mockResolvedValue(undefined);
  // The default account is a new one: no password yet, so the signup flow
  // routes to /set-password.
  mockGetMyCredentials.mockResolvedValue({
    password_set: false,
    reauth_due: false,
    phone: '+254700000004',
  });
  mockSignup.mockResolvedValue({
    access_token: 'a',
    refresh_token: 'r',
    scope: 'network',
    sacco_id: 0,
    role: 'customer',
    created: true,
  });
  mockJoin.mockResolvedValue({ sacco_id: 2, role: 'customer', created: true });
  mockListInvitations.mockResolvedValue([]);
  mockCreateInvitation.mockResolvedValue({
    id: 7,
    sacco_id: 1,
    phone: '+254700000002',
    name: 'Joseph Kimani',
    role: 'depot_handler',
    expires_at: '2026-12-10T00:00:00Z',
    token: 'tok-123',
    accept_path: '/staff/accept?token=tok-123',
  });
  mockProfile.mockResolvedValue({
    id: 1,
    name: 'Test Umoja Shuttle',
    slug: 'test-umoja-shuttle',
    tagline: '',
    contact_phone: '',
    public_signup: true,
  });
  mockLink.mockResolvedValue({
    sacco_id: 1,
    name: 'Test Umoja Shuttle',
    slug: 'test-umoja-shuttle',
    path: '/s/test-umoja-shuttle',
    public_signup: true,
  });
  mockInvitationOtp.mockResolvedValue({
    status: 'code sent',
    phone_hint: '+2547…678',
    sacco_name: 'Test Umoja Shuttle',
    role: 'depot_handler',
  });
  mockAccept.mockResolvedValue({
    access_token: 'a',
    refresh_token: 'r',
    scope: 'tenant',
    sacco_id: 1,
    role: 'depot_handler',
    created: true,
  });
  mockPlatformSaccos.mockResolvedValue([
    { id: 1, name: 'Test Umoja Shuttle', created_at: '2026-01-01T00:00:00Z' },
    { id: 2, name: 'Test Rift Valley Express', created_at: '2026-01-01T00:00:00Z' },
  ]);
}