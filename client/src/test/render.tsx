// Shared RNTL render helper (QueryClient + theme). Returns the result so tests use
// result.getByTestId (the global `screen` proxy is unreliable from a helper module).
import React, { type ReactElement } from 'react';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeTestProvider } from '../theme/ThemeProvider';

export async function renderWithProviders(ui: ReactElement, opts?: { dark?: boolean }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return await render(
    <QueryClientProvider client={queryClient}>
      <ThemeTestProvider dark={opts?.dark}>{ui}</ThemeTestProvider>
    </QueryClientProvider>,
  );
}
