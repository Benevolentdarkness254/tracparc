// Pure theme-mode state. Resolution (system -> light/dark) and persistence are
// handled by ThemeProvider; this store only holds the user's chosen mode so any
// component (e.g. a settings toggle) can read/write it without prop drilling.
import { create } from 'zustand';
import type { ThemeMode } from './tokens';

interface ThemeModeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

export const useThemeMode = create<ThemeModeState>((set) => ({
  mode: 'system',
  setMode: (mode) => set({ mode }),
}));
