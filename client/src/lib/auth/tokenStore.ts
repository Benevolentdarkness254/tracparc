// Refresh token lives in secure storage (Keychain/Keystore); the short-lived
// access token lives in memory only (never persisted) so a stolen device dump
// cannot replay it. All secure-store access is guarded so Jest/web (where the
// native module may be unavailable) degrade to in-memory only.
import * as SecureStore from 'expo-secure-store';

const REFRESH_KEY = 'tracparc.refresh_token';

let accessToken: string | null = null;
let refreshTokenMem: string | null = null;

function available(): boolean {
  return SecureStore.isAvailableAsync !== undefined;
}

export const tokenStore = {
  getAccess(): string | null {
    return accessToken;
  },
  setAccess(token: string): void {
    accessToken = token;
  },
  clearAccess(): void {
    accessToken = null;
  },

  async getRefresh(): Promise<string | null> {
    if (refreshTokenMem !== null) return refreshTokenMem;
    try {
      const value = available() ? await SecureStore.getItemAsync(REFRESH_KEY) : null;
      refreshTokenMem = value;
      return value;
    } catch {
      return null;
    }
  },
  async setRefresh(token: string): Promise<void> {
    refreshTokenMem = token;
    try {
      if (available()) await SecureStore.setItemAsync(REFRESH_KEY, token);
    } catch {
      /* memory-only fallback */
    }
  },
  async clearRefresh(): Promise<void> {
    refreshTokenMem = null;
    try {
      if (available()) await SecureStore.deleteItemAsync(REFRESH_KEY);
    } catch {
      /* ignore */
    }
  },
  async clearAll(): Promise<void> {
    accessToken = null;
    await this.clearRefresh();
  },
};
