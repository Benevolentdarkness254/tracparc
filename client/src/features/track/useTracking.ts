// Authenticated tracking: a customer token has no SACCO claim, so the server
// walks their memberships. Polled so the map follows the vehicle.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function useTracking(code: string) {
  return useQuery({
    queryKey: ['tracking', code],
    queryFn: () => endpoints.getTracking(code),
    enabled: code.length > 0,
    refetchInterval: 15_000,
  });
}
