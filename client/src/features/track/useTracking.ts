// Authenticated tracking hook — derived journey state for a parcel the
// caller may see. A customer's token has no SACCO claim, so the server walks
// their memberships; a staff token reads its own tenant. Polled so the map
// follows the vehicle instead of showing a one-off snapshot.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function useTracking(code: string) {
  return useQuery({
    queryKey: ['tracking', code],
    queryFn: () => endpoints.getTracking(code),
    enabled: code.length > 0,
    // Keep the staff parcel view's map current as new vehicle fixes arrive.
    refetchInterval: 15_000,
  });
}
