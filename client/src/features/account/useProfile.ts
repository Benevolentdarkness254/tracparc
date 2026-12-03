// Own account details; the token carries only id/SACCO/role, so name and phone
// are read once. The key includes the user id so a previous account's name
// never leaks beside the next one's role.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';
import { useAuthStore } from '../../lib/auth/authStore';

export function useProfile(enabled = true) {
  const userId = useAuthStore((s) => s.identity?.userId);
  return useQuery({
    queryKey: ['my-profile', userId],
    queryFn: () => endpoints.getMyProfile(),
    enabled: enabled && !!userId,
    // Name and phone change rarely; a stale cache beats a spinner on every avatar.
    staleTime: 5 * 60 * 1000,
  });
}
