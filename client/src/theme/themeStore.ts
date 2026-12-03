// Theme-mode state only: resolution (system -> light/dark) and persistence live in
// ThemeProvider; this lets any component read/write the mode without prop drilling.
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
