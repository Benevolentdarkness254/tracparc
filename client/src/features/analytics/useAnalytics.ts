// Packet S12 — read-only analytics hook. Same read-heavy shape as useRates:
// TanStack Query for server state, no custody/outbox involvement. Analytics is
// an aggregate read (ops + observer only); there is no mutation path here.
// Foreground refetch is TanStack Query's focus refetch (AppState in RN).
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function analyticsKey() {
  return ['analytics'] as const;
}

export function useAnalytics() {
  return useQuery({
    queryKey: analyticsKey(),
    queryFn: async () => {
      const analytics = await endpoints.getAnalytics();
      return analytics;
    },
    refetchOnWindowFocus: true,
  });
}
