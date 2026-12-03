// Axios client with single-flight refresh: attach the in-memory access token; on 401 refresh
// ONCE (concurrent 401s share one promise), rotate both tokens, replay once; on failure clear
// the session. Refresh uses plain axios (no interceptors) to avoid recursion.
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
    // Plain axios: must not pass through the 401 interceptor.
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
    // Auth endpoints surface their own 401s; retrying would double-post verify and burn a token.
    if (AUTH_PATHS.some((p) => (original.url ?? '').startsWith(p))) {
      return Promise.reject(error);
    }
    // The refresh call itself failed; don't recurse.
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
    return api(original);
  },
);

// Cold-start rehydration: the stored refresh token is the only credential surviving a restart;
// spend it once to get an access token and hydrate identity before routing.
export async function bootstrapSession(): Promise<boolean> {
  if (tokenStore.getAccess() && useAuthStore.getState().status === 'authenticated') {
    return true;
  }
  return refreshOnce();
}

// Maps an axios error to {message, code}; the auth codes drive client routing.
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
