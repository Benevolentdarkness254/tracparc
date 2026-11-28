// Shared RNTL render helper: QueryClient + theme providers around a screen.
// Returns the full render result so tests use result.getByTestId (the global
// `screen` proxy is not reliably wired when render lives in a helper module).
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
