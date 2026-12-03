// Cursor-paginated notification inbox; alerts are generated from the custody log.
import { useInfiniteQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export const NOTIFICATIONS_PAGE_SIZE = 20;

export function notificationsKey() {
  return ['notifications'] as const;
}

export function useNotifications() {
  return useInfiniteQuery({
    queryKey: notificationsKey(),
    queryFn: ({ pageParam }) =>
      endpoints.getNotifications({ limit: NOTIFICATIONS_PAGE_SIZE, before: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.length === 0 ? undefined : Math.min(...lastPage.map((n) => n.id)),
    refetchOnWindowFocus: true,
  });
}
