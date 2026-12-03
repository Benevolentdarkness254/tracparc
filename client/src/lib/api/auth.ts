// Auth calls and the sign-in flow: passwords everyday, OTPs for first sign-in, reset and
// 30-day re-verification (D10). After verify/login, identity is hydrated from JWT claims.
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

// Step-up carries only an access token (suv claim): it elevates the CURRENT session.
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

// Stores ONLY the elevated access token; the session's refresh token is untouched.
export async function verifyStepUp(phone: string, code: string): Promise<StepUpPair> {
  const { data } = await api.post<StepUpPair>('/v1/auth/otp/verify', { phone, code, purpose: 'stepup' });
  tokenStore.setAccess(data.access_token);
  useAuthStore.getState().hydrateFromAccess(data.access_token);
  return data;
}

// Throws with the server's error body attached; callers branch on apiErrorCode(err).code.
export async function login(phone: string, password: string): Promise<TokenPair> {
  const { data } = await api.post<TokenPair>('/v1/auth/login', { phone, password });
  await adoptTokens(data);
  return data;
}

// Creating a password requires a fresh OTP (JWT `suv`); changing one requires the current password.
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

export async function adoptTokens(pair: TokenPair): Promise<void> {
  tokenStore.setAccess(pair.access_token);
  await tokenStore.setRefresh(pair.refresh_token);
  useAuthStore.getState().hydrateFromAccess(pair.access_token);
}

// A person is global (D17): a customer may belong to several SACCOs, a staff
// role to exactly one. `platform` is separate — TracPrac staff belong to no SACCO.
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

// Moves the CURRENT session; only the access token changes, so it lasts one token lifetime.
export async function switchWorkspace(workspace: 'platform' | number): Promise<WorkspaceToken> {
  const { data } = await api.post<WorkspaceToken>('/v1/auth/switch-workspace', { workspace });
  tokenStore.setAccess(data.access_token);
  useAuthStore.getState().hydrateFromAccess(data.access_token);
  // Reset the cache so no screen keeps rows from the old scope; resetQueries refetches them.
  await queryClient.resetQueries();
  return data;
}

// Every SACCO; slug + staff_count separate an onboarded tenant from an idle one (D21).
export interface PlatformSacco {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  contact_phone: string;
  public_signup: boolean;
  staff_count: number;
  created_at: string;
}

export async function getPlatformSaccos(): Promise<PlatformSacco[]> {
  const { data } = await api.get<{ saccos: PlatformSacco[] }>('/v1/admin/saccos');
  return data.saccos;
}
