// Read-only analytics aggregate (ops + observer only); no mutation path here.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function analyticsKey() {
  return ['analytics'] as const;
}

export function useAnalytics() {
  return useQuery({
    queryKey: analyticsKey(),
    queryFn: async () => {
      const analytics = await endpoints.getAnalytics();
      return analytics;
    },
    refetchOnWindowFocus: true,
  });
}
