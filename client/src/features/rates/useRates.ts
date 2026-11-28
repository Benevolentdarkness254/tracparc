// Exemplar A read hook — the staff rate table follows the same read-heavy shape:
// TanStack Query for server state, no custody/outbox involvement. Rates are
// read-only config (rows are retired, never deleted), so there is no mutation
// path here. Foreground refetch is TanStack Query's focus refetch (AppState in RN).
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function ratesKey() {
  return ['rates'] as const;
}

export function useRates() {
  return useQuery({
    queryKey: ratesKey(),
    queryFn: async () => {
      const rates = await endpoints.getRates();
      return rates;
    },
    refetchOnWindowFocus: true,
  });
}
