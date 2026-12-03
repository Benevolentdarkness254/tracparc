// Authentication calls and the sign-in flow. Passwords are the everyday
// credential; one-time codes cover first sign-in, password reset and the
// 30-day re-verification (D10). After verify/login, tokens are stored and the
// identity store is hydrated from the JWT claims so role-gated UI is available
// immediately, before any profile fetch.
import { api } from './client';
import { tokenStore } from '../auth/tokenStore';
import { useAuthStore } from '../auth/authStore';
import { queryClient } from '../queryClient';

export async function requestOtp(phone: string, purpose?: 'signup'): Promise<void> {
  await api.post('/v1/auth/otp', purpose ? { phone, purpose } : { phone });
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
}

// Step-up response carries only an access token (suv claim) — never a refresh
// token — because it elevates the CURRENT session, it doesn't open a new one.
export interface StepUpPair {
  access_token: string;
  step_up: true;
}

export interface CredentialsStatus {
  password_set: boolean;
  reauth_due: boolean;
  phone: string;
}

export async function verifyOtp(phone: string, code: string, purpose?: 'stepup'): Promise<TokenPair> {
  const { data } = await api.post<TokenPair>('/v1/auth/otp/verify', purpose ? { phone, code, purpose } : { phone, code });
  await adoptTokens(data);
  return data;
}

// Step-up verification for sensitive actions (loss report). Stores ONLY the
// elevated access token; the session's refresh token is untouched.
export async function verifyStepUp(phone: string, code: string): Promise<StepUpPair> {
  const { data } = await api.post<StepUpPair>('/v1/auth/otp/verify', { phone, code, purpose: 'stepup' });
  tokenStore.setAccess(data.access_token);
  useAuthStore.getState().hydrateFromAccess(data.access_token);
  return data;
}

// Everyday sign-in. Throws with the server's error body attached — callers
// branch on `apiErrorCode(err).code` (password_not_set / account_locked /
// reverification_required).
export async function login(phone: string, password: string): Promise<TokenPair> {
  const { data } = await api.post<TokenPair>('/v1/auth/login', { phone, password });
  await adoptTokens(data);
  return data;
}

// Create or change the account password. First-time creation (no password yet)
// requires a fresh OTP verification within the last 10 minutes (JWT `suv`);
// changing an existing password requires the current one.
export async function setPassword(newPassword: string, currentPassword?: string): Promise<void> {
  await api.post('/v1/auth/password', {
    new_password: newPassword,
    ...(currentPassword !== undefined ? { current_password: currentPassword } : {}),
  });
}

export async function getMyCredentials(): Promise<CredentialsStatus> {
  const { data } = await api.get<CredentialsStatus>('/v1/my/credentials');
  return data;
}

// Store a freshly obtained token pair and derive identity from the access JWT.
export async function adoptTokens(pair: TokenPair): Promise<void> {
  tokenStore.setAccess(pair.access_token);
  await tokenStore.setRefresh(pair.refresh_token);
  useAuthStore.getState().hydrateFromAccess(pair.access_token);
}

// A SACCO the signed-in person belongs to, and the role they hold there.
// A person is global (D17): a customer can belong to several SACCOs, while a
// staff role belongs to exactly one. `platform` is separate — TracPrac's own
// staff belong to no SACCO.
export interface Membership {
  sacco_id: number;
  sacco_name: string;
  role: string;
  source: string;
  status: string;
  created_at: string;
}

export interface WorkspaceSummary {
  scope: string;
  sacco_id?: number;
  role: string;
}

export interface MembershipsResponse {
  memberships: Membership[];
  platform: boolean;
  current: WorkspaceSummary;
}

// The account area reads who the caller is and where they may work.
export async function getMyMemberships(): Promise<MembershipsResponse> {
  const { data } = await api.get<MembershipsResponse>('/v1/my/memberships');
  return data;
}

export interface WorkspaceToken {
  access_token: string;
  scope: string;
  sacco_id: number;
  role: string;
}

// Move the CURRENT session to another workspace: "platform" for TracPrac's
// staff, or a SACCO id the caller belongs to. Only the access token changes —
// the refresh token still opens the sign-in default, so a switched session
// lasts one access-token lifetime.
export async function switchWorkspace(workspace: 'platform' | number): Promise<WorkspaceToken> {
  const { data } = await api.post<WorkspaceToken>('/v1/auth/switch-workspace', { workspace });
  tokenStore.setAccess(data.access_token);
  useAuthStore.getState().hydrateFromAccess(data.access_token);
  // The cache belonged to the old scope; drop it so no screen keeps showing
  // rows the new workspace may not contain.
  queryClient.clear();
  return data;
}

// Every SACCO on the platform — the tech admin's cross-SACCO view.
export interface PlatformSacco {
  id: number;
  name: string;
  created_at: string;
}

export async function getPlatformSaccos(): Promise<PlatformSacco[]> {
  const { data } = await api.get<{ saccos: PlatformSacco[] }>('/v1/admin/saccos');
  return data.saccos;
}
