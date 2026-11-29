// Read hook for the current SACCO's branding (ANCHOR §17 D9). Keyed by the
// signed-in SACCO so it refetches when the tenant changes; disabled until there
// is a session, so a cold boot falls back to the bundled default theme instead
// of firing an unauthenticated request.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';
import { useAuthStore } from '../../lib/auth/authStore';

export function useBranding() {
  const saccoId = useAuthStore((s) => s.identity?.saccoId);
  return useQuery({
    queryKey: ['branding', saccoId ?? 'none'],
    queryFn: () => endpoints.getBranding(),
    enabled: !!saccoId,
    staleTime: 5 * 60_000,
  });
}