// Loyalty view — read-heavy TanStack Query over GET /v1/my/loyalty. Display
// only: tiers count DELIVERED parcels, not weight, and the ledger is append-only
// server data. No custody/outbox involvement.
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
