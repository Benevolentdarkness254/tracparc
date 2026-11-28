// Authenticated tracking hook — derived journey state for a parcel you own.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function useTracking(code: string) {
  return useQuery({
    queryKey: ['tracking', code],
    queryFn: () => endpoints.getTracking(code),
    enabled: code.length > 0,
  });
}
