// Axios client with a single-flight refresh flow:
//  - attach the in-memory access token to every authenticated request;
//  - on 401, refresh ONCE (concurrent 401s share one promise), rotate both
//    tokens, then replay the original request once;
//  - if refresh fails or there is no refresh token, clear the session.
// The refresh call uses plain axios (no interceptors) to avoid recursion.
import axios, {
  AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { API_BASE_URL } from '../config/env';
import { tokenStore } from '../auth/tokenStore';
import { useAuthStore } from '../auth/authStore';

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

const AUTH_PATHS = ['/v1/auth/otp', '/v1/auth/otp/verify', '/v1/auth/refresh', '/v1/auth/login'];

api.interceptors.request.use((config) => {
  const url = config.url ?? '';
  const isAuth = AUTH_PATHS.some((p) => url.startsWith(p));
  const token = tokenStore.getAccess();
  if (token && !isAuth) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshInFlight: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const refresh = await tokenStore.getRefresh();
  if (!refresh) return false;
  try {
    // Plain axios instance — must not pass through the 401 interceptor.
    const { data } = await axios.post(
      `${API_BASE_URL}/v1/auth/refresh`,
      { refresh_token: refresh },
      { timeout: 15000 },
    );
    const access = data?.access_token as string | undefined;
    const nextRefresh = data?.refresh_token as string | undefined;
    if (!access || !nextRefresh) return false;
    tokenStore.setAccess(access);
    await tokenStore.setRefresh(nextRefresh);
    useAuthStore.getState().hydrateFromAccess(access);
    return true;
  } catch {
    return false;
  }
}

function refreshOnce(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = doRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryConfig | undefined;
    const status = error.response?.status;
    if (status !== 401 || !original || original._retry) {
      return Promise.reject(error);
    }
    // Auth endpoints surface their own 401s (invalid code, phone not
    // provisioned). Refreshing/retrying here would double-post the verify
    // request, burn a valid refresh token on a bad code, and turn a clear
    // "invalid code" into a confusing delayed failure.
    if (AUTH_PATHS.some((p) => (original.url ?? '').startsWith(p))) {
      return Promise.reject(error);
    }
    // Don't try to refresh when the refresh call itself failed.
    if ((original.url ?? '').startsWith('/v1/auth/refresh')) {
      await useAuthStore.getState().clear();
      return Promise.reject(error);
    }
    original._retry = true;
    const ok = await refreshOnce();
    if (!ok) {
      await useAuthStore.getState().clear();
      return Promise.reject(error);
    }
    // Retry with the new token (request interceptor will attach it).
    return api(original);
  },
);

// Cold-start rehydration. The access token is memory-only, so a stored refresh
// token is the only credential that survives an app restart; spend it once here
// to obtain a fresh access token and hydrate the identity store before routing.
export async function bootstrapSession(): Promise<boolean> {
  if (tokenStore.getAccess() && useAuthStore.getState().status === 'authenticated') {
    return true;
  }
  return refreshOnce();
}

// Map an axios error to {message, code} from the server's error body. The
// auth endpoints carry a machine-readable `code` (step_up_required,
// reverification_required, password_not_set, account_locked, wrong_password)
// that drives client routing — apiErrorMessage keeps the plain message.
export function apiErrorCode(error: unknown): { message: string; code?: string } {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: string; code?: string } | undefined;
    if (data?.error) return { message: data.error, code: data.code };
    if (error.response) return { message: `Request failed (${error.response.status})` };
    if (error.code === 'ECONNABORTED') return { message: 'Request timed out' };
    return { message: 'Network unavailable — changes are saved on this device' };
  }
  return { message: error instanceof Error ? error.message : 'Something went wrong' };
}

// Map any axios error to the server's {"error": "..."} message verbatim.
export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    if (error.response) return `Request failed (${error.response.status})`;
    if (error.code === 'ECONNABORTED') return 'Request timed out';
    return 'Network unavailable — changes are saved on this device';
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}
