// Session identity store. Mirrors the JWT claims the server signs (sub/sacco/
// role) so role-gated navigation and data scoping work offline. The tokenStore
// remains the source of truth for the actual token bytes; this store is derived
// state and is cleared whenever the session is cleared.
import { create } from 'zustand';
import { decodeAccessClaims, type AccessClaims } from './decodeToken';
import { tokenStore } from './tokenStore';
import { queryClient } from '../queryClient';

export interface Identity {
  userId: string;
  saccoId: string;
  role: string;
  // Which world the session acts in (D17): 'tenant' (SACCO staff),
  // 'network' (customer, records span their SACCOs) or 'platform' (TracPrac
  // staff). Screens branch on it to know whether saccoId is a real tenant.
  scope: string;
}

interface AuthState {
  identity: Identity | null;
  claims: AccessClaims | null;
  status: 'idle' | 'authenticating' | 'authenticated';
  hydrateFromAccess: (access: string) => void;
  clear: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  identity: null,
  claims: null,
  status: 'idle',
  hydrateFromAccess: (access) => {
    const claims = decodeAccessClaims(access);
    if (!claims) {
      set({ identity: null, claims: null, status: 'idle' });
      return;
    }
    set({
      claims,
      identity: {
        userId: claims.sub,
        saccoId: claims.sacco,
        role: claims.role,
        scope: claims.scope,
      },
      status: 'authenticated',
    });
  },
  clear: async () => {
    // The query cache belongs to the session that filled it. Draining it here
    // is what stops the next account signing in on this device from seeing the
    // rows this one loaded (name, parcels, tickets) until they refetch.
    queryClient.clear();
    await tokenStore.clearAll();
    set({ identity: null, claims: null, status: 'idle' });
  },
}));
