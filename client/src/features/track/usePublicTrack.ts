// Public tracking hooks — no identity required: status/timeline and location.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function usePublicTrack(code: string) {
  return useQuery({
    queryKey: ['public-track', code],
    queryFn: () => endpoints.track(code),
    enabled: code.length > 0,
  });
}

export function usePublicTracking(code: string) {
  return useQuery({
    queryKey: ['public-tracking', code],
    queryFn: () => endpoints.trackDetail(code),
    enabled: code.length > 0,
    retry: 1,
    // Live map: poll so the page re-reads the newest fix; React Query clears
    // the interval on unmount.
    refetchInterval: 15_000,
  });
}
