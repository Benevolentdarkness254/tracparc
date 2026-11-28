// Authentication calls and the sign-in flow. After verify, tokens are stored
// and the identity store is hydrated from the JWT claims so role-gated UI is
// available immediately, before any profile fetch.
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

export async function verifyOtp(phone: string, code: string): Promise<TokenPair> {
  const { data } = await api.post<TokenPair>('/v1/auth/otp/verify', { phone, code });
  await adoptTokens(data);
  return data;
}

// Store a freshly obtained token pair and derive identity from the access JWT.
export async function adoptTokens(pair: TokenPair): Promise<void> {
  tokenStore.setAccess(pair.access_token);
  await tokenStore.setRefresh(pair.refresh_token);
  useAuthStore.getState().hydrateFromAccess(pair.access_token);
}
