// The one query cache for the app.
//
// It lives in a module rather than in a component so that signing out can
// drain it: a cache that outlives the session would hand the next person who
// signs in on this device the previous account's rows (their name on the home
// screen, their parcels, their complaint tickets) until each query refetched.
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});
