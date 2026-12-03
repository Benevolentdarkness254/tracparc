// Read-only rate config (rows are retired, never deleted); no mutation path.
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
