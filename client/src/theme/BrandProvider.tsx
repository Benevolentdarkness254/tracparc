// Provides resolved per-SACCO branding (ANCHOR §17 D9) to the tree, ABOVE ThemeProvider
// so the theme can overlay the tenant palette and BrandLogo can swap the mark. Never gates
// rendering: until branding loads (or when offline) it supplies DEFAULT_BRANDING.
import React, { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_BRANDING, type SaccoBranding } from './branding';
import { useBranding } from '../features/branding/useBranding';

const BrandContext = createContext<SaccoBranding>(DEFAULT_BRANDING);

export function useResolvedBranding(): SaccoBranding {
  return useContext(BrandContext);
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const { data } = useBranding();
  return (
    <BrandContext.Provider value={data ?? DEFAULT_BRANDING}>
      {children}
    </BrandContext.Provider>
  );
}