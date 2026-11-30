// The signed-in user's own account details.
//
// The session token carries only the id, the SACCO and the role (ANCHOR keeps
// the phone out of the token), so the name and the phone are read from the
// server once per session and cached by react-query. Every screen that shows
// an account face shares this one query.
//
// The cache key carries the user id on purpose: one key for every user would
// hand the previous account's name to the next one — signing out as Grace
// and back in as the administrator would still draw "Grace Wanjiru" beside
// the administrator's role.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';
import { useAuthStore } from '../../lib/auth/authStore';

export function useProfile(enabled = true) {
  const userId = useAuthStore((s) => s.identity?.userId);
  return useQuery({
    queryKey: ['my-profile', userId],
    queryFn: () => endpoints.getMyProfile(),
    enabled: enabled && !!userId,
    // The name and phone change rarely; a stale cache entry is better than a
    // spinner on every screen that draws an avatar.
    staleTime: 5 * 60 * 1000,
  });
}
