// The one query cache, in a module rather than a component so signing out can drain it:
// a cache that outlives the session would hand the next signer-in the previous account's rows.
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});
