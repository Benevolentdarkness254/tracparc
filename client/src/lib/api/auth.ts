// Authentication calls and the sign-in flow. Passwords are the everyday
// credential; one-time codes cover first sign-in, password reset and the
// 30-day re-verification (D10). After verify/login, tokens are stored and the
// identity store is hydrated from the JWT claims so role-gated UI is available
// immediately, before any profile fetch.
import { api } from './client';
import { tokenStore } from '../auth/tokenStore';
import { useAuthStore } from '../auth/authStore';

export async function requestOtp(phone: string): Promise<void> {
  await api.post('/v1/auth/otp', { phone });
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
