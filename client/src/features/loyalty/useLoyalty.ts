// Loyalty view; tiers count DELIVERED parcels and the ledger is append-only.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function loyaltyKey() {
  return ['loyalty'] as const;
}

export function useLoyalty() {
  return useQuery({
    queryKey: loyaltyKey(),
    queryFn: () => endpoints.getMyLoyalty(),
    refetchOnWindowFocus: true,
  });
}
