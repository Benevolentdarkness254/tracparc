// Branding for the current SACCO; keyed by saccoId so a tenant change refetches,
// and disabled without a session so a cold boot uses the bundled theme.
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