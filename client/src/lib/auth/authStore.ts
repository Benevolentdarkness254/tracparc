// Session identity derived from the JWT claims the server signs (sub/sacco/role/scope), so
// role-gated navigation and scoping work offline. tokenStore owns the token bytes.
import { create } from 'zustand';
import { decodeAccessClaims, type AccessClaims } from './decodeToken';
import { tokenStore } from './tokenStore';
import { queryClient } from '../queryClient';

export interface Identity {
  userId: string;
  saccoId: string;
  role: string;
  // Which world the session acts in (D17): 'tenant', 'network' or 'platform'. Screens branch
  // on it to know whether saccoId is a real tenant.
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
    // The query cache belongs to the session that filled it; draining it stops the
    // next account on this device from seeing the previous user's rows until refetch.
    queryClient.clear();
    await tokenStore.clearAll();
    set({ identity: null, claims: null, status: 'idle' });
  },
}));
