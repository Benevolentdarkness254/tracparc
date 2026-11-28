// Public tracking hooks — no identity required. Two independent reads: the
// stripped custody projection (status + timeline) and the location state.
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
  });
}
