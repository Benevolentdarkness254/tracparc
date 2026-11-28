// Session identity store. Mirrors the JWT claims the server signs (sub/sacco/
// role) so role-gated navigation and data scoping work offline. The tokenStore
// remains the source of truth for the actual token bytes; this store is derived
// state and is cleared whenever the session is cleared.
import { create } from 'zustand';
import { decodeAccessClaims, type AccessClaims } from './decodeToken';
import { tokenStore } from './tokenStore';

export interface Identity {
  userId: string;
  saccoId: string;
  role: string;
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
      },
      status: 'authenticated',
    });
  },
  clear: async () => {
    await tokenStore.clearAll();
    set({ identity: null, claims: null, status: 'idle' });
  },
}));
